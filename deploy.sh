#!/bin/bash
set -e

echo "🚀 Päivitetään Kulkeeko Suomi -sivusto Cloudflare Pagesiin..."
cd "$(dirname "$0")"

npx -y wrangler@3.114.0 pages deploy web --project-name kulkeeko-suomi --branch main --commit-dirty=true

echo "✅ Valmis! Sivusto on julkaistu osoitteessa: https://kulkeeko-suomi.pages.dev"
