async function avoidEnemy(bot) {
    const HOSTILE = [
        "zombie","skeleton","spider","creeper","enderman","witch",
        "blaze","ghast","slime","phantom","drowned","husk","stray",
        "pillager","vindicator","ravager","zombified_piglin","piglin_brute"
    ];
    const enemy = bot.nearestEntity(e =>
        HOSTILE.includes(e.name) && e.position.distanceTo(bot.entity.position) < 16
    );
    if (!enemy) {
        bot.chat("No nearby enemies to avoid.");
        return;
    }
    const dx = bot.entity.position.x - enemy.position.x;
    const dz = bot.entity.position.z - enemy.position.z;
    const len = Math.sqrt(dx * dx + dz * dz) || 1;
    const tx = Math.floor(bot.entity.position.x + (dx / len) * 10);
    const tz = Math.floor(bot.entity.position.z + (dz / len) * 10);
    const ty = Math.floor(bot.entity.position.y);
    try {
        await bot.pathfinder.goto(new GoalBlock(tx, ty, tz));
    } catch (e) {
        bot.chat("Could not pathfind away, standing ground.");
    }
}
