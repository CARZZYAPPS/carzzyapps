// Names people are likely to give a team of their own. Like more-names.js, the commentators of Football and Hockey
// have recorded them all ("The Dragons"); any other is said by the Worker (learn in voice.js).
// After adding one, record it: voice-src/make-voices.py football and hockey, with "changed".
export const MORE_TEAMS = `
Aces, Admirals, Aliens, All Stars, Alligators, Alphas, Anacondas, Angels, Ants, Apes, Archers, Armadillos, Arrows, Assassins, Astronauts, Astros, Avalanche, Avengers, Aviators, Axes,
Badgers, Bananas, Bandits, Barbarians, Barons, Barracudas, Bats, Battleships, Beagles, Bears, Beasts, Beavers, Bees, Bengals, Big Cats, Bills, Bisons, Black Bears, Black Cats, Black Hawks, Blackhawks, Blades, Blaze, Blazers, Blizzard, Blue Devils, Blue Jackets, Blue Jays, Blues, Bobcats, Bombers, Bosses, Braves, Breakers, Brewers, Broncos, Browns, Bruins, Buccaneers, Buckeyes, Bucks, Buffaloes, Bulldogs, Bullets, Bulls, Butchers,
Canadiens, Canucks, Capitals, Captains, Cardinals, Carzzies, Cats, Cavaliers, Celtics, Champions, Champs, Chargers, Cheetahs, Chickens, Chiefs, Chipmunks, Cobras, Colts, Comets, Commanders, Condors, Cosmos, Cougars, Cowboys, Coyotes, Crabs, Crocodiles, Crows, Crusaders, Cubs, Cyborgs, Cyclones,
Dark Knights, Demons, Destroyers, Devils, Diamonds, Dinosaurs, Dodgers, Dogs, Dolphins, Dominators, Donkeys, Dragons, Dreamers, Drillers, Ducks, Dynamite, Dynamo, Dynasty,
Eagles, Earthquakes, Elephants, Elite, Elks, Emperors, Enforcers, Explorers, Express,
Falcons, Fire, Firebirds, Fireflies, Flames, Flares, Flash, Flyers, Force, Foxes, Frogs, Fury,
Galaxy, Gamers, Gators, Geckos, Generals, Ghosts, Giants, Gladers, Gladiators, Goats, Golden Bears, Golden Eagles, Golden Knights, Gophers, Gorillas, Great Whites, Green Dragons, Griffins, Grizzlies, Guardians,
Hammerheads, Hammers, Hamsters, Hawkeyes, Hawks, Heat, Hedgehogs, Heroes, Hippos, Hogs, Honey Badgers, Hornets, Horses, Hounds, Huntsmen, Hunters, Hurricanes, Huskies, Hyenas,
Ice Bears, Icebergs, Ice Dogs, Ice Hawks, Iguanas, Inferno, Invaders, Iron Men, Islanders,
Jackals, Jackets, Jackrabbits, Jaguars, Jayhawks, Jets, Jokers, Juggernauts,
Kangaroos, Killer Bees, Killer Whales, Kings, Kittens, Knights, Koalas, Kodiaks, Komodos, Krakens, Kraken,
Lakers, Lancers, Lasers, Legends, Lemurs, Leopards, Lightning, Lions, Lizards, Llamas, Lobsters, Lumberjacks, Lynx,
Magic, Mammoths, Maple Leafs, Marauders, Mariners, Marlins, Mavericks, Meteors, Mets, Mighty Ducks, Miners, Minutemen, Monarchs, Mongooses, Monkeys, Monsters, Moose, Mountain Lions, Mountaineers, Mustangs,
Narwhals, Nationals, Nets, Night Owls, Nighthawks, Ninjas, Nomads, Nuggets,
Octopuses, Oilers, Orcas, Orioles, Otters, Outlaws, Owls,
Packers, Pandas, Panthers, Patriots, Pelicans, Penguins, Phantoms, Phoenix, Pigeons, Pigs, Pilots, Pioneers, Piranhas, Pirates, Pistons, Pitbulls, Polar Bears, Potatoes, Power, Predators, Pumas, Pythons,
Rabbits, Raccoons, Racers, Raiders, Rams, Rangers, Raptors, Rattlers, Rattlesnakes, Ravens, Rays, Reapers, Rebels, Red Devils, Red Dragons, Red Hawks, Red Sox, Red Wings, Reds, Renegades, Rhinos, Riders, River Hawks, Roadrunners, Robots, Rockets, Rockies, Royals, Rulers,
Saber Tooths, Sabers, Sabres, Sailors, Saints, Samurai, Savages, Scorpions, Sea Hawks, Sea Lions, Seahawks, Seals, Senators, Shadows, Sharks, Silver Foxes, Skeletons, Skyhawks, Slayers, Sloths, Snakes, Snow Leopards, Soldiers, Sonics, Sooners, Spartans, Speedsters, Spiders, Spurs, Squirrels, Stallions, Stars, Steelers, Steelheads, Stingers, Stingrays, Storm, Strikers, Summits, Sun Devils, Suns, Superstars, Surge, Swordfish,
Tacos, Tarantulas, Tar Heels, Terminators, Terriers, Texans, Thunder, Thunderbirds, Thunderbolts, Thunder Cats, Tides, Tigers, Timberwolves, Titans, Tornadoes, Toros, Trailblazers, Trojans, Turkeys, Turtles, Twins, Twisters,
Unicorns, United, Untouchables,
Vampires, Venom, Vikings, Vipers, Volcanoes, Volunteers, Vultures,
Walruses, Warlocks, Warriors, Wasps, Wave, Whales, White Sox, White Tigers, Wild, Wild Cats, Wildcats, Winners, Wizards, Wolf Pack, Wolverines, Wolves, Wombats, Wranglers,
Yankees, Yellow Jackets, Yetis, Zebras, Zombies`.split(",").map((n) => n.trim()).filter((n, i, all) => n && all.indexOf(n) === i);
