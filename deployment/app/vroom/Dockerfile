FROM ghcr.io/vroom-project/vroom-docker@sha256:247d5683d6745c755d718a156d16b16aac80baccc276a003a68b986c13883b08
COPY vroom.yml /vroom-express/config.yml
WORKDIR /vroom-express
# Vercel routes to $PORT (80 since late 2026); logs go to writable /tmp.
ENV PORT=8080 VROOM_LOG=/tmp
USER 65534:65534
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "exec node src/index.js --port \"${PORT:-8080}\""]
