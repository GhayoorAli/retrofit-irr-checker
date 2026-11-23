#!/bin/sh
# Opens every /data/in/*.xlsx in LibreOffice Calc, recalculates and saves to /data/out.
set -eu
cp -r /opt/lo-profile /tmp/lo-profile
mkdir -p /data/out
soffice -env:UserInstallation=file:///tmp/lo-profile --headless --calc --convert-to xlsx --outdir /data/out /data/in/*.xlsx
