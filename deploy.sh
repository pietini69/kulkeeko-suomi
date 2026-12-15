#!/bin/bash
set -e

echo "🚀 Päivitetään Kulkeeko Suomi -sivusto Cloudflare Pagesiin..."
cd "$(dirname "$0")"

npx -y wrangler pages deploy web --project-name kulkeeko-suomi --branch main --commit-dirty=true

echo "✅ Sivusto julkaistu: https://kulkeekosuomi.fi (https://kulkeeko-suomi.pages.dev)"

if [ -x "./deploy_collector.sh" ]; then
    ./deploy_collector.sh || echo "⚠️  Kerääjäsynkkaus palautti varoituksen (sivusto kuitenkin julkaistu)."
fi
