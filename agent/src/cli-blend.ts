// npm run blend -- [status|faucet|supply <usdc>|withdraw <usdc>]
import { WALLETS, TESTNET } from "./config.ts";
import { blendFaucet, blendPosition, blendSupply, blendWithdraw } from "./blend.ts";

const [cmd = "status", amt] = process.argv.slice(2);
const kp = WALLETS.treasury;
if (!kp) throw new Error("TREASURY_SECRET missing: run npm run setup first");
const link = (h: string) => `${TESTNET.explorer}/tx/${h}`;

if (cmd === "faucet") console.log("faucet:", link(await blendFaucet(kp)));
if (cmd === "supply") console.log("supply:", link(await blendSupply(kp, Number(amt ?? 100))));
if (cmd === "withdraw") console.log("withdraw:", link(await blendWithdraw(kp, Number(amt ?? 50))));
console.log(await blendPosition(kp.publicKey()));
