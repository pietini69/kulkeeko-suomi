#!/bin/bash
set -e

echo "🚀 Päivitetään Kulkeeko Suomi -sivusto Cloudflare Pagesiin..."
cd "$(dirname "$0")"

npx -y wrangler pages deploy web --project-name kulkeeko-suomi --branch main --commit-dirty=true

echo "✅ Valmis! Sivusto on julkaistu osoitteessa: https://kulkeeko-suomi.pages.dev"
