#!/bin/sh
# Builds Hub for https://talalaljasser.github.io/hub/ and publishes it to the gh-pages branch.
set -e
cd "$(dirname "$0")/.."
if [ -f .env.local ]; then
  echo "Remove .env.local first: it points the app at local test servers." >&2
  exit 1
fi
REMOTE="$(git remote get-url origin)"
NAME="$(git config user.name)"
EMAIL="$(git config user.email)"
npm test
BASE_PATH=/hub/ npm run build
touch dist/.nojekyll
cd dist
git init -q -b gh-pages
git add -A
git -c user.name="$NAME" -c user.email="$EMAIL" commit -q -m "Deploy $(date -u +%Y-%m-%dT%H:%MZ)"
git push -q -f "$REMOTE" gh-pages
rm -rf .git
echo "Published: https://talalaljasser.github.io/hub/"
