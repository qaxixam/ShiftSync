import Redis from "ioredis";
declare global {
   var redis:Redis| undefined
}
if(!global.redis){
    // lazyConnect: open the connection when the first command is sent, not the moment this file is imported.
    // That keeps `next build` (which imports the routes but sends no commands) from trying to reach Redis.
    global.redis = new Redis(process.env.REDIS_URL!, { lazyConnect: true })
    // Without a listener, every connection hiccup is printed as an "Unhandled error event". ioredis already retries
    // on its own, so this just logs one short line instead.
    global.redis.on("error", (err) => console.error("[redis]", err.message || err.name));
}
const redis = global.redis;

export default redis;