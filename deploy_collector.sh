#!/bin/bash
set -euo pipefail

# Synkronoi Kulkeeko Suomi -kerääjä ja keskinäiset vahtiskriptit
# automaattisesti sekä mini-gateway:lle että Windows-varapalvelimelle (COMFY).

cd "$(dirname "$0")"
LOCAL_SHA=$(shasum -a 256 collector/collect.py | awk '{print $1}')

echo "🔄 Synkronoidaan Kulkeeko Suomi -skriptit (collect.py sha256=${LOCAL_SHA:0:12})..."

# 1) mini-gateway (ensisijainen palvelin)
if ssh -o ConnectTimeout=4 -o BatchMode=yes mini-gateway 'true' 2>/dev/null; then
    scp -q collector/collect.py mini-gateway:/opt/kulkeeko/collect.py
    echo "  ✅ mini-gateway: /opt/kulkeeko/collect.py päivitetty"
    if [ "${1:-}" = "--all" ]; then
        scp -q collector/peer_watchdog.py collector/dump_db_sync.py mini-gateway:/tmp/
        echo "  ℹ️  peer_watchdog.py & dump_db_sync.py kopioitu /tmp/:iin (vaatii sudo install -m 755 /opt/kulkeeko/)"
    fi
else
    echo "  ⚠️  mini-gateway ei vastannut — ohitettu"
fi

# 2) COMFY Windows (varapalvelin / failover)
if ssh -o ConnectTimeout=4 -o BatchMode=yes win 'exit 0' 2>/dev/null; then
    scp -q collector/collect.py collector/win_failover_watchdog.py win:C:/KulkeekoFailover/
    echo "  ✅ COMFY Windows: C:/KulkeekoFailover/collect.py & win_failover_watchdog.py päivitetty"
else
    echo "  ⚠️  COMFY Windows ei vastannut — ohitettu"
fi

echo "✅ Kerääjäsynkkaus valmis."
