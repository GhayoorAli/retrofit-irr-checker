# Headless LibreOffice Calc, used to recalculate the exported reference workbooks
# with an independent spreadsheet engine (see scripts/verify-libreoffice.ts).
# Debian's -nogui build ships the headless display plugin; Alpine's package does not.
FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-calc-nogui fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
# Force a full recalculation when opening .xlsx files, so no cached value is trusted.
COPY registrymodifications.xcu /opt/lo-profile/user/registrymodifications.xcu
COPY recalculate.sh /usr/local/bin/recalculate
RUN chmod +x /usr/local/bin/recalculate
ENTRYPOINT ["recalculate"]
