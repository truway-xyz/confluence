import { poolState, agentState, rampState, orderCount } from "../chain.ts";
import { WALLETS } from "../config.ts";
console.log(await poolState());
console.log(await agentState(WALLETS.agents.VES!.publicKey()));
console.log(await rampState("abroad"), await orderCount());
