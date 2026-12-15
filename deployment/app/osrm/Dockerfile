FROM ghcr.io/project-osrm/osrm-backend@sha256:729461bcc9ae9e6aafa92c0f93db9b060a32e85d5e72092c01ae4a4a9f1eb564 AS prepare
WORKDIR /data
# Immutable public Geofabrik extract, checked before preprocessing. OSM: ODbL.
RUN wget -q https://download.geofabrik.de/europe/belgium-261207.osm.pbf -O belgium.osm.pbf \
 && echo '0b1a15a5caea8dfb62bf911c4781ba4ca47f179f082b54e2fcdf967f8613127f  belgium.osm.pbf' | sha256sum -c - \
 && osrm-extract --threads 2 -p /opt/car.lua belgium.osm.pbf \
 && osrm-partition --threads 2 belgium.osrm \
 && osrm-customize --threads 2 belgium.osrm \
 && rm belgium.osm.pbf
FROM ghcr.io/project-osrm/osrm-backend@sha256:729461bcc9ae9e6aafa92c0f93db9b060a32e85d5e72092c01ae4a4a9f1eb564
COPY --from=prepare /data /data
ENV PORT=8080
USER 65534:65534
EXPOSE 8080
CMD ["sh", "-c", "exec osrm-routed --algorithm mld --threads 2 --max-table-size 220 --max-viaroute-size 220 --port ${PORT:-8080} /data/belgium.osrm"]
