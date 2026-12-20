#!/usr/bin/env bash
# Writes the testnet demo wallet secrets from the Stellar CLI keystore into .env.demo (git-ignored).
set -euo pipefail
cd "$(dirname "$0")/.."
{
  echo "ROUTER_SECRET=$(stellar keys show tb-router)"
  echo "TREASURY_SECRET=$(stellar keys show tb-treasury)"
  echo "USER_SECRET=$(stellar keys show tb-user)"
  echo "AGENT_VES_SECRET=$(stellar keys show tb-agent-ve)"
  echo "AGENT_COP_SECRET=$(stellar keys show tb-agent-co)"
  echo "AGENT_CLP_SECRET=$(stellar keys show tb-agent-cl)"
  echo "AGENT_BRL_SECRET=$(stellar keys show tb-agent-br)"
} > .env.demo
chmod 600 .env.demo
echo "wrote .env.demo"
