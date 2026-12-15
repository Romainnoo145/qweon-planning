"""Explicit, guarded, atomic demo setup. No startup hook calls this module."""
import uuid
import secrets
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import make_url, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from qweon.core.roles import Principal, Role
from qweon.core.scoping import organisation_select, scoped_delete, scoped_select
from qweon.core.security import hash_password, password_problem
from qweon.core.settings import Settings
from qweon.features.auth.models import Membership, Organisation, User
from qweon.features.demo.models import DemoAction, DemoScenario
from qweon.features.demo.scenario import load_scenario
from qweon.features.driver.completion import complete_stop_in_transaction
from qweon.features.driver.service import trip_stops
from qweon.features.fleet.models import Driver, Place, Vehicle
from qweon.features.orders.models import Order, OrderStop
from qweon.features.orders.normalise import row_source
from qweon.features.orders.planner_client import PlannerClient
from qweon.features.orders.service import new_order
from qweon.features.planning.answer import parse_answer
from qweon.features.planning.models import Proposal, Trip
from qweon.features.planning.out import load_routes
from qweon.features.planning.release import _store_trips
from qweon.features.planning.service import _store
from qweon.features.planning.snapshot import Snapshot, build_snapshot
from qweon.features.planning.vans import Van


def guard(settings: Settings, organisation_id: uuid.UUID) -> None:
    actual = make_url(settings.database_url.get_secret_value()).database
    if (not settings.demo_enabled or organisation_id != settings.demo_organisation_id
        or not settings.demo_database_name or not settings.demo_database_name.startswith('qweon_demo_')
        or actual != settings.demo_database_name):
        raise ValueError('Demo-inrichting geweigerd: database en organisatie moeten exact overeenkomen met de demo-instellingen.')


async def seed_demo(db: AsyncSession, settings: Settings, organisation_id: uuid.UUID, anchor: date,
                    planner: PlannerClient, now: datetime, *, apply: bool, reset: bool = False,
                    password: str | None = None) -> dict:
    guard(settings, organisation_id)
    actual = (await db.execute(text('SELECT current_database()'))).scalar_one()
    if actual != settings.demo_database_name:
        raise ValueError('Demo-inrichting geweigerd: verbonden met een andere database.')
    scenario = load_scenario(anchor)
    report = {'version': scenario.config.version, 'anchor': anchor.isoformat(), 'orders': 126, 'vehicles': 6, 'unchanged': False}
    existing = (await db.execute(organisation_select(DemoScenario, organisation_id))).scalar_one_or_none()
    if existing and not reset:
        if existing.version != scenario.config.version or existing.anchor_date != anchor:
            raise ValueError('Demo bestaat met een andere datum of versie. Gebruik expliciet demo-reset.')
        return {**report, 'unchanged': True}
    if not apply:
        return {**report, 'dryRun': True}
    # Release the read transaction before routing. Mutations begin only after the road
    # service succeeds and the independent capacity/coverage validator accepts its result.
    await db.rollback()
    principal = Principal(uuid.uuid4(), uuid.uuid4(), Role.ORG_ADMIN, organisation_id, scenario.config.loginEmail, 'Demobeheerder')
    common = dict(organisation_id=organisation_id, created_at=now, updated_at=now, revision=1, active=True)
    places = [Place(id=uuid.uuid4(), name=p.name, address=p.address, country_code=p.country_code,
                    latitude=Decimal(str(p.coordinates.lat)), longitude=Decimal(str(p.coordinates.lng)),
                    is_default=i == 0, **common) for i, p in enumerate([scenario.depot, *scenario.places]) if p.coordinates]
    drivers = [Driver(id=uuid.uuid4(), name=name, app_access=False, **common) for name in scenario.drivers]
    colors = ['petrol', 'pruim', 'bos', 'roest', 'indigo', 'oker']
    vehicles = [Vehicle(id=uuid.uuid4(), name=scenario.config.vehicleNames[i], plate=f'DEMO-{i+1:02}', color=colors[i],
                        capacity_kg=v.capacity.weightKg, capacity_liters=v.capacity.volumeLiters, depot_id=places[0].id,
                        default_driver_id=drivers[i].id, return_to_depot=True, **common) for i,v in enumerate(scenario.vehicles)]
    orders, stops, example = [], [], []
    for name, day in scenario.days.items():
        for index, row in enumerate(day.orders):
            order, own = new_order(principal, now, row_source(row), day.date)
            if name == 'exceptions' and index == 4:
                order.status = 'cancelled'
            if name == 'exceptions' and index == 0:
                own[1].geocode_status = 'ambiguous'
                own[1].geocode_note = 'Vul straat, huisnummer, postcode en gemeente in of kies een adres uit het adresboek.'
            orders.append(order)
            stops.extend(own)
            if name == 'example':
                example.append((order, {s.kind:s for s in own}))
    dims = ['weightKg', 'volumeLiters']
    vans = {str(v.id):Van(v, places[0], drivers[i]) for i,v in enumerate(vehicles)}
    plan = {'revision':scenario.config.version, 'date':anchor.isoformat(), 'dimensions':dims, 'roundMode':'single_depot_round',
            'vehicles':[van.planner_input(dims) for van in vans.values()],
            'orders':[{'id':str(o.id), 'pickup':[s['pickup'].lng,s['pickup'].lat], 'delivery':[s['delivery'].lng,s['delivery'].lat],
                       'demand':{'weightKg':o.weight_kg,'volumeLiters':o.volume_liters}} for o,s in example]}
    answer = parse_answer(await planner.plan(plan), Snapshot(plan, '', [], [], vans))
    if len(answer.routes) != 6 or answer.unassigned:
        raise ValueError('Demo vereist zes volledige routes zonder ongeplande opdrachten.')
    try:
        await db.execute(text('SELECT pg_advisory_xact_lock(hashtext(:key))'), {'key':f'demo-seed:{organisation_id}'})
        existing = (await db.execute(organisation_select(DemoScenario, organisation_id))).scalar_one_or_none()
        if existing and not reset:
            if existing.anchor_date != anchor or existing.version != scenario.config.version:
                raise ValueError('Demo werd tegelijk met een andere datum of versie ingericht.')
            await db.rollback()
            return {**report, 'unchanged':True}
        if not existing:
            for model in (Order, Vehicle, Place, Driver, Proposal):
                if (await db.execute(scoped_select(model, principal).limit(1))).first():
                    raise ValueError('Demo-inrichting geweigerd: bestaande bedrijfsgegevens zonder scenario.')
        org = await db.get(Organisation, organisation_id)
        if org is None:
            db.add(Organisation(id=organisation_id, name=scenario.config.organisationName, status='active', created_at=now, updated_at=now))
            await db.flush()
        user = (await db.execute(select(User).where(User.email == scenario.config.loginEmail))).scalar_one_or_none()
        if user is None:
            if password is None or password_problem(password):
                raise ValueError('Demo-init vereist een veilig wachtwoord via een privébestand.')
            user = User(id=principal.user_id, email=scenario.config.loginEmail, name='Demobeheerder',
                        password_hash=await hash_password(password, settings.bcrypt_rounds), is_platform_admin=False,
                        is_active=True, created_at=now, updated_at=now)
            db.add(user)
            await db.flush()
            db.add(Membership(user_id=user.id, organisation_id=organisation_id, role='org_admin', created_at=now))
        else:
            membership = (await db.execute(scoped_select(Membership, principal).where(Membership.user_id == user.id))).scalar_one_or_none()
            if user.is_platform_admin or membership is None or membership.role != 'org_admin':
                raise ValueError('Demo-account hoort niet bij deze demo-organisatie.')
        # Synthetic team members make edit/reset/invitation flows visible. No mail is sent.
        # Existing accounts and user changes are preserved during a scenario reset.
        for email, name, accepted in (
            ('mila.demo@example.com', 'Mila De Clerck', True),
            ('niels.demo@example.com', 'Niels Vandenberghe', False),
        ):
            member = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
            if member is None:
                member = User(id=uuid.uuid4(), email=email, name=name,
                    password_hash=await hash_password(secrets.token_urlsafe(32), settings.bcrypt_rounds) if accepted else None,
                    is_platform_admin=False, is_active=True, created_at=now, updated_at=now)
                db.add(member)
                await db.flush()
                db.add(Membership(user_id=member.id, organisation_id=organisation_id, role='planner', created_at=now))
        if existing:
            # Reset only the explicitly selected synthetic scenario; auth rows are untouched.
            for model in (DemoAction, Trip, Proposal, Order, Vehicle, Driver, Place):
                await db.execute(scoped_delete(model, principal))
        db.add_all(places + drivers)
        await db.flush()
        db.add_all(vehicles)
        await db.flush()
        db.add_all(orders)
        await db.flush()
        db.add_all(stops)
        await db.flush()
        snapshot = await build_snapshot(db, principal, anchor, [v.id for v in vehicles], dims, 'single_depot_round')
        proposal = Proposal(id=uuid.uuid4(), organisation_id=organisation_id, planning_date=anchor, status='released', revision=2,
                            input_fingerprint=snapshot.fingerprint, dimensions=dims, round_mode='single_depot_round', warnings=answer.warnings,
                            vehicle_ids=[str(v.id) for v in vehicles], engine=answer.engine, calculated_at=now, unassigned=[],
                            created_at=now, updated_at=now, released_at=now)
        db.add(proposal)
        await db.flush()
        _store(db, principal, proposal, answer, snapshot)
        await db.flush()
        await _store_trips(db, principal, now, proposal, await load_routes(db, principal, proposal.id),
                           {v.id:drivers[i] for i,v in enumerate(vehicles)}, {o.id:o for o,_ in example})
        for order,_ in example:
            order.status = 'planned'
            order.revision += 1
        await db.flush()
        trips = {t.vehicle_id:t for t in (await db.execute(scoped_select(Trip, principal))).scalars()}
        for index, vehicle in enumerate(vehicles):
            trip = trips[vehicle.id]
            tasks = await trip_stops(db, principal, trip)
            completed = len(tasks) if index == 0 else max(1,len(tasks)//2) if index < 4 else 0
            for task in tasks[:completed]:
                await complete_stop_in_transaction(db, principal, drivers[index], task.id, uuid.uuid4(), None, now)
                await db.flush()
        if existing:
            existing.version, existing.anchor_date, existing.updated_at = scenario.config.version, anchor, now
            existing.revision += 1
        else:
            db.add(DemoScenario(organisation_id=organisation_id, version=scenario.config.version, anchor_date=anchor, revision=1, updated_at=now))
        await db.commit()
        return report
    except Exception:
        await db.rollback()
        raise
