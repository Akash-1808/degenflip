#!/usr/bin/env bash
set -e
GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'

echo -e "${CYAN}DEGENFLIP — DEPLOY${NC}"

stellar keys generate --global house  --network testnet 2>/dev/null || true
stellar keys generate --global player --network testnet 2>/dev/null || true
stellar keys fund house  --network testnet
stellar keys fund player --network testnet
HOUSE=$(stellar keys address house)
PLAYER=$(stellar keys address player)
XLM_TOKEN=$(stellar contract id asset --asset native --network testnet)
echo -e "${GREEN}✓ House  : ${HOUSE}${NC}"
echo -e "${GREEN}✓ Player : ${PLAYER}${NC}"

cd contract
cargo build --target wasm32-unknown-unknown --release
WASM="target/wasm32-unknown-unknown/release/degenflip.wasm"
cd ..

WASM_HASH=$(stellar contract upload --network testnet --source house --wasm contract/${WASM})
CONTRACT_ID=$(stellar contract deploy --network testnet --source house --wasm-hash ${WASM_HASH})
echo -e "${GREEN}✓ CONTRACT_ID: ${CONTRACT_ID}${NC}"

# Approve 1000 XLM for house, deposit 500 XLM bank
stellar contract invoke --network testnet --source house --id ${XLM_TOKEN} \
  -- approve --from ${HOUSE} --spender ${CONTRACT_ID} \
  --amount 5000000000 --expiration_ledger 3110400 2>&1 || true

stellar contract invoke --network testnet --source house --id ${CONTRACT_ID} \
  -- initialize --admin ${HOUSE} --xlm_token ${XLM_TOKEN} --deposit 5000000000 2>&1 || true

# Proof flip from player
stellar contract invoke --network testnet --source player --id ${XLM_TOKEN} \
  -- approve --from ${PLAYER} --spender ${CONTRACT_ID} \
  --amount 20000000 --expiration_ledger 3110400 2>&1 || true

TX_RESULT=$(stellar contract invoke \
  --network testnet --source player --id ${CONTRACT_ID} \
  -- flip \
  --player ${PLAYER} \
  --choice '"Heads"' \
  --bet 10000000 \
  --xlm_token ${XLM_TOKEN} 2>&1)

TX_HASH=$(echo "$TX_RESULT" | grep -oP '[0-9a-f]{64}' | head -1)
echo -e "${GREEN}✓ Proof TX: ${TX_HASH}${NC}"

cat > frontend/.env << EOF
VITE_CONTRACT_ID=${CONTRACT_ID}
VITE_XLM_TOKEN=${XLM_TOKEN}
VITE_NETWORK_PASSPHRASE=Test SDF Network ; September 2015
VITE_SOROBAN_RPC_URL=https://soroban-testnet.stellar.org
EOF

echo ""
echo -e "${CYAN}CONTRACT : ${CONTRACT_ID}${NC}"
echo -e "${CYAN}PROOF TX : ${TX_HASH}${NC}"
echo -e "${CYAN}EXPLORER : https://stellar.expert/explorer/testnet/contract/${CONTRACT_ID}${NC}"
echo "Next: cd frontend && npm install && npm run dev"
