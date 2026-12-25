#!/bin/sh
# Fabrique dans sortie/ : LaBesace.exe, l'installateur et la fiche de version lue par la mise à jour.
set -e
cd "$(dirname "$0")/.."; V=$(tr -d ' \r\n' < version.txt); mkdir -p sortie; rm -f sortie/*
[ -d build/node_modules ] || (cd build && npm install --no-audit --no-fund)
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -H windowsgui" -o sortie/LaBesace.exe .
node build/res.mjs sortie/LaBesace.exe
V4=$(echo "$V.0.0.0" | cut -d. -f1-4)
makensis -V2 -INPUTCHARSET UTF8 "-DVERSION=$V" "-DVERSION4=$V4" "-DEXE=../sortie/LaBesace.exe" "-DSORTIE=../sortie/LaBesace-Installateur.exe" installateur/installateur.nsi
node -e 'const f=require("fs"),c=require("crypto"),b=f.readFileSync("sortie/LaBesace.exe");let n="";try{n=f.readFileSync("nouveautes.txt","utf8").split(/\r?\n\r?\n/)[0].split(/\r?\n/).slice(1).join("\n").trim()}catch{};f.writeFileSync("sortie/version.json",JSON.stringify({version:process.argv[1],size:b.length,sha256:c.createHash("sha256").update(b).digest("hex"),notes:n},null,1))' "$V"
ls -l sortie; cat sortie/version.json
