import * as StellarSdk from '@stellar/stellar-sdk'
import { isConnected, requestAccess, signTransaction } from '@stellar/freighter-api'

const CONTRACT_ID = (import.meta.env.VITE_CONTRACT_ID       || '').trim()
const XLM_TOKEN   = (import.meta.env.VITE_XLM_TOKEN         || '').trim()
const NET         = (import.meta.env.VITE_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015').trim()
const RPC_URL     = (import.meta.env.VITE_SOROBAN_RPC_URL   || 'https://soroban-testnet.stellar.org').trim()
const DUMMY       = 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN'

export const rpc = new StellarSdk.rpc.Server(RPC_URL)

export async function connectWallet() {
  const { isConnected: connected } = await isConnected()
  if (!connected) throw new Error('Freighter not installed.')
  const { address, error } = await requestAccess()
  if (error) throw new Error(error)
  return address
}

async function sendTx(publicKey, op) {
  const account = await rpc.getAccount(publicKey)
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE, networkPassphrase: NET,
  }).addOperation(op).setTimeout(60).build()
  const sim = await rpc.simulateTransaction(tx)
  if (StellarSdk.rpc.Api.isSimulationError(sim)) throw new Error(sim.error)
  const prepared = StellarSdk.rpc.assembleTransaction(tx, sim).build()
  const result = await signTransaction(prepared.toXDR(), { networkPassphrase: NET })
  if (result.error) throw new Error(result.error)
  const signed = StellarSdk.TransactionBuilder.fromXDR(result.signedTxXdr, NET)
  const sent = await rpc.sendTransaction(signed)
  return pollTx(sent.hash)
}

// Returns { hash, won } by reading the simulation return value
export async function flip(player, choice, betXlm) {
  const stroops = Math.ceil(betXlm * 10_000_000)
  // approve
  await sendTx(player, new StellarSdk.Contract(XLM_TOKEN).call(
    'approve',
    StellarSdk.Address.fromString(player).toScVal(),
    StellarSdk.Address.fromString(CONTRACT_ID).toScVal(),
    new StellarSdk.XdrLargeInt('i128', BigInt(stroops)).toI128(),
    StellarSdk.xdr.ScVal.scvU32(3_110_400),
  ))
  // flip
  const hash = await sendTx(player, new StellarSdk.Contract(CONTRACT_ID).call(
    'flip',
    StellarSdk.Address.fromString(player).toScVal(),
    StellarSdk.xdr.ScVal.scvVec([StellarSdk.xdr.ScVal.scvSymbol(choice)]),
    new StellarSdk.XdrLargeInt('i128', BigInt(stroops)).toI128(),
    StellarSdk.Address.fromString(XLM_TOKEN).toScVal(),
  ))
  return hash
}

async function readContract(op) {
  const dummy = new StellarSdk.Account(DUMMY, '0')
  const tx = new StellarSdk.TransactionBuilder(dummy, {
    fee: StellarSdk.BASE_FEE, networkPassphrase: NET,
  }).addOperation(op).setTimeout(30).build()
  const sim = await rpc.simulateTransaction(tx)
  return StellarSdk.scValToNative(sim.result.retval)
}

const tc = () => new StellarSdk.Contract(CONTRACT_ID)

// Read the flip result from the transaction
export async function getFlipResult(txHash) {
  try {
    for (let i = 0; i < 20; i++) {
      const r = await rpc.getTransaction(txHash)
      if (r.status === 'SUCCESS') {
        // Parse return value from result meta
        const retVal = r.resultMetaXdr
          ? StellarSdk.scValToNative(r.returnValue)
          : null
        return retVal
      }
      await new Promise(r => setTimeout(r, 2000))
    }
  } catch { return null }
  return null
}

export async function getStats() {
  try {
    const s = await readContract(tc().call('stats'))
    return Array.isArray(s) ? s : [0n, 0n, 0n, 0n]
  } catch { return [0n, 0n, 0n, 0n] }
}

export async function getBankBalance() {
  try {
    return Number(await readContract(tc().call(
      'bank_balance',
      StellarSdk.Address.fromString(XLM_TOKEN).toScVal(),
    )))
  } catch { return 0 }
}

async function pollTx(hash) {
  for (let i = 0; i < 30; i++) {
    const r = await rpc.getTransaction(hash)
    if (r.status === 'SUCCESS') return hash
    if (r.status === 'FAILED')  throw new Error('Transaction failed on-chain')
    await new Promise(r => setTimeout(r, 2000))
  }
  throw new Error('Transaction timed out')
}

export const xlm   = s => (Number(s) / 10_000_000).toFixed(2)
export const short = a => a ? `${a.toString().slice(0,5)}…${a.toString().slice(-4)}` : '—'
export const payout = (bet) => (bet * 2 * (10000 - 200) / 10000).toFixed(2)
export { CONTRACT_ID }
