async function eatAnyFood(bot) {
    if (bot.food >= 20) {
        bot.chat("Not hungry.");
        return;
    }
    const FOOD_NAMES = [
        "cooked_beef", "cooked_porkchop", "cooked_mutton", "cooked_chicken",
        "cooked_rabbit", "cooked_salmon", "cooked_cod", "bread", "apple",
        "golden_apple", "carrot", "baked_potato", "pumpkin_pie",
        "mushroom_stew", "rabbit_stew", "beetroot_soup"
    ];
    for (const name of FOOD_NAMES) {
        if (!mcData.itemsByName[name]) continue;
        const item = bot.inventory.findInventoryItem(mcData.itemsByName[name].id);
        if (item) {
            await bot.equip(item, "hand");
            await bot.consume();
            bot.chat(`Ate ${name}.`);
            return;
        }
    }
    bot.chat("No food available.");
}
