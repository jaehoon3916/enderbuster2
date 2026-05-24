async function attackNearest(bot) {
    const HOSTILE = [
        "zombie","skeleton","spider","creeper","enderman","witch",
        "blaze","ghast","slime","phantom","drowned","husk","stray",
        "pillager","vindicator","ravager","zombified_piglin","piglin_brute"
    ];
    const monster = bot.nearestEntity(e =>
        HOSTILE.includes(e.name) && e.position.distanceTo(bot.entity.position) < 32
    );
    if (!monster) {
        bot.chat("No hostile mobs nearby.");
        return;
    }
    await killMob(bot, monster.name, 60);
}
