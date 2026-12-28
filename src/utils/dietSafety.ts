import type { Meal } from '../data/recipes';

/**
 * The one strict check that decides whether a recipe may be shown to someone, given the diets,
 * excluded foods and health conditions of everyone the meal is for. Browser and server both use it.
 *
 * - It reads the ingredients, the name and the steps. Diet tags are never trusted.
 * - "Contains it" and "cannot tell" are both a fail: a shop-bought product that often hides the food
 *   (curry paste, stock, granola) only passes if the ingredient says so, e.g. "vegan curry paste".
 * - Conditions and diets we have no rule for (say "Low FODMAP") cannot be checked from ingredients.
 *   Then only recipes generated for exactly that condition are allowed (see Meal.generatedFor).
 */
export interface DietConstraints {
  dietary?: string[];
  dislikedIngredients?: string[];
  healthConditions?: string[];
}

export interface DietCheck {
  ok: boolean;
  /** Plain-language reason, only when ok is false. */
  reason?: string;
}

interface FoodGroup {
  /** Foods that break the rule wherever they appear. */
  blocked: string[];
  /** Foods that break the rule, but whose word means something else in cooking steps ("toast the nuts"). */
  blockedInIngredients?: string[];
  /** Products that often contain the food, so they need an explicit label such as "gluten-free". */
  unverified?: string[];
  /** Phrases that contain a blocked word but are fine ("coconut milk"). Regex source. */
  safe?: string[];
  /** Labels that make an ingredient fine ("vegan", "gluten free"). Regex source. */
  qualifiers?: string[];
  /** Labels that only settle an "unverified" product ("vegetable" stock has no meat). Regex source. */
  unverifiedQualifiers?: string[];
}

const PLANT = ['vegan', 'plant based'];
const VEGGIE = [...PLANT, 'vegetarian', 'veggie', 'meatless', 'meat free', 'mock', 'beyond', 'impossible'];
const PLANT_MILK = '(?:coconut|almond|soy|soya|oat|rice|cashew|hemp|pea|hazelnut|macadamia|flax|pistachio|walnut|nut|plant)';
const ANY_OF = (words: string) => `(?:${words})`;

const PORK = [
  'pork', 'ham', 'bacon', 'gammon', 'prosciutto', 'pancetta', 'salami', 'pepperoni', 'chorizo', 'mortadella', 'guanciale',
  'speck', 'nduja', 'lard', 'carnitas', 'chicharron', 'soppressata', 'capicola', 'coppa', 'bratwurst', 'kielbasa',
  'black pudding', 'crackling', 'spam', 'gelatin', 'gelatine',
];
const LAND_MEAT = [
  'meat', 'beef', 'steak', 'veal', 'lamb', 'mutton', 'goat', 'sausage', 'hot dog', 'hotdog', 'frankfurter', 'chicken', 'turkey',
  'duck', 'goose', 'poultry', 'quail', 'pheasant', 'venison', 'rabbit', 'bison', 'buffalo', 'elk', 'ostrich', 'liver', 'kidney', 'oxtail',
  'brisket', 'rib eye', 'ribeye', 'short rib', 'spare rib', 'sirloin', 'tenderloin', 'drumstick', 'suet', 'tallow', 'schmaltz', 'bone broth',
  'bone marrow', 'jerky', 'biltong', 'meatball', 'meatloaf', 'hamburger', 'cheeseburger', 'bresaola', 'pastrami', 'bologna', 'bolognese',
  'foie gras', 'pate', 'haggis', 'tripe', 'offal', 'giblet', 'demi glace', 'collagen', 'pepperoncini sausage', 'carne asada', 'pollo',
];
const MEAT: FoodGroup = {
  blocked: [...PORK, ...LAND_MEAT],
  blockedInIngredients: ['mince', 'ribs', 'wing', 'thigh', 'burger patty', 'patty', 'cold cut', 'cutlet', 'schnitzel'],
  unverified: ['stock', 'broth', 'bouillon', 'stock cube', 'gravy', 'refried bean', 'marshmallow', 'gummy', 'consomme'],
  safe: [
    'kidney beans?', 'goats? (?:cheese|milk|butter|yogh?urt)', 'buffalo (?:mozzarella|sauce|cauliflower)', 'hamburger buns?',
    `${ANY_OF('cauliflower|cabbage|mushroom|tofu|celeriac|aubergine|eggplant|watermelon|portobello')} (?:steak|wing|cutlet|schnitzel)s?`,
    `${ANY_OF('bean|lentil|chickpea|vegetable|falafel|tofu|quinoa|mushroom|beetroot|potato')} (?:burger )?patt(?:y|ies)`,
    'celery ribs?', 'ribs?(?: of)? celery', '(?:coconut|nut|walnut|soy|jackfruit) meat', 'cream of tartar', 'steak (?:seasoning|spice|fries)',
    'chicken of the woods',
  ],
  qualifiers: VEGGIE,
  unverifiedQualifiers: ['vegetable', 'mushroom', 'miso'],
};
const FISH: FoodGroup = {
  blocked: [
    'fish', 'seafood', 'salmon', 'tuna', 'cod', 'haddock', 'hake', 'tilapia', 'trout', 'halibut', 'mackerel', 'sardine', 'anchovy', 'herring', 'pilchard',
    'sea bass', 'seabass', 'sea bream', 'branzino', 'snapper', 'mahi mahi', 'swordfish', 'pollock', 'flounder', 'plaice', 'monkfish', 'catfish',
    'barramundi', 'pangasius', 'basa', 'whitefish', 'grouper', 'turbot', 'carp', 'eel', 'unagi', 'caviar', 'roe', 'tobiko', 'bottarga', 'bonito',
    'katsuobushi', 'dashi', 'surimi', 'lox', 'kipper', 'gravlax', 'nam pla', 'worcestershire', 'furikake', 'ceviche', 'sashimi',
  ],
  blockedInIngredients: ['sole', 'perch', 'bass', 'smelt'],
  unverified: ['curry paste', 'kimchi', 'caesar', 'tapenade', 'puttanesca', 'xo sauce', 'sambal'],
  safe: ['kombu dashi', 'shiitake dashi'],
  qualifiers: [...VEGGIE, 'fish free'],
};
const SHELLFISH: FoodGroup = {
  blocked: [
    'shellfish', 'seafood', 'shrimp', 'prawn', 'scampi', 'crab', 'crabmeat', 'crabcake', 'lobster', 'crayfish', 'crawfish', 'langoustine', 'clam', 'mussel', 'oyster',
    'scallop', 'squid', 'calamari', 'octopus', 'cuttlefish', 'krill', 'abalone', 'conch', 'cockle', 'whelk', 'snail', 'escargot', 'belacan',
  ],
  unverified: ['curry paste', 'kimchi', 'xo sauce', 'sambal', 'fish stock', 'surimi'],
  safe: ['(?:king )?oyster mushrooms?', 'lobster mushrooms?', 'crab ?apples?'],
  qualifiers: [...VEGGIE, 'shellfish free'],
};
const DAIRY: FoodGroup = {
  blocked: [
    'dairy', 'milk', 'butter', 'buttermilk', 'buttercream', 'cheese', 'cheesecake', 'cream', 'yogurt', 'yoghurt', 'ghee', 'whey', 'casein', 'caseinate', 'lactose', 'curd',
    'custard', 'parmesan', 'parmigiano', 'mozzarella', 'feta', 'cheddar', 'ricotta', 'mascarpone', 'halloumi', 'paneer', 'gouda', 'brie', 'camembert',
    'gruyere', 'pecorino', 'romano', 'asiago', 'provolone', 'manchego', 'burrata', 'stracciatella', 'queso', 'cotija', 'quark', 'skyr', 'kefir', 'creme', 'crema',
    'fraiche', 'labneh', 'tzatziki', 'bechamel', 'alfredo', 'raita', 'gelato', 'dulce de leche', 'roquefort', 'gorgonzola', 'stilton', 'emmental', 'edam',
    'havarti', 'colby', 'monterey jack', 'pepper jack', 'boursin', 'halfandhalf', 'nutella', 'milkshake', 'panna cotta', 'lassi', 'cheeseburger', 'ganache',
  ],
  unverified: [
    'pesto', 'margarine', 'chocolate', 'chocolate chip', 'caramel', 'toffee', 'fudge', 'granola', 'brioche', 'croissant', 'puff pastry', 'pastry', 'naan', 'biscuit',
    'cookie', 'cake', 'brownie', 'muffin', 'scone', 'pancake mix', 'waffle', 'ranch', 'caesar', 'protein powder', 'protein bar', 'energy bar', 'ladyfinger',
    'tikka masala', 'korma', 'mashed potato', 'creamer', 'salad dressing', 'white sauce', 'graham cracker',
  ],
  safe: [
    `${PLANT_MILK} (?:milk|cream|yogh?urt|butter|cheese|kefir|creamer|custard)`,
    `${ANY_OF('peanut|sunflower|seed|sesame|apple|cocoa|cacao|shea|pecan|tahini|pumpkin|watermelon seed|tiger ?nut')} (?:seed )?butter`,
    'butter ?beans?', 'butter lettuce', 'butterhead', 'cream of tartar', '(?:bean|tofu|soy) curds?',
    'rice cakes?', 'dark chocolate', 'cacao nibs?', 'corn ?cakes?',
  ],
  qualifiers: [...PLANT, 'dairy free', 'non dairy', 'nondairy', 'milk free'],
};
const EGG: FoodGroup = {
  blocked: [
    'egg', 'yolk', 'albumen', 'mayonnaise', 'mayo', 'aioli', 'meringue', 'hollandaise', 'bearnaise', 'frittata', 'omelette', 'omelet', 'quiche', 'custard', 'lemon curd',
    'eggnog', 'carbonara', 'shakshuka', 'tartar sauce', 'tartare sauce', 'remoulade', 'macaron', 'macaroon', 'huevos',
  ],
  unverified: [
    'fresh pasta', 'ravioli', 'tortellini', 'gnocchi', 'ramen', 'brioche', 'pastry', 'cake', 'cookie', 'brownie', 'muffin', 'waffle', 'pancake mix', 'marshmallow', 'caesar',
    'ranch', 'ladyfinger', 'coleslaw', 'potato salad', 'thousand island', 'salad dressing',
  ],
  safe: ['(?:flax|flaxseed|chia|aquafaba) eggs?', 'rice cakes?', 'corn ?cakes?'],
  qualifiers: [...PLANT, 'egg free', 'eggless'],
};
const HONEY: FoodGroup = {
  blocked: ['honey', 'beeswax', 'royal jelly', 'bee pollen', 'propolis', 'honeycomb', 'shellac', 'isinglass', 'carmine', 'cochineal'],
  unverified: ['granola', 'energy bar', 'protein bar', 'bbq sauce', 'barbecue sauce', 'honey mustard'],
  qualifiers: PLANT,
};
const GF_FLOUR = ANY_OF('almond|rice|coconut|corn|maize|tapioca|chickpea|gram|besan|buckwheat|potato|cassava|sorghum|teff|millet|quinoa|arrowroot|soy|soya|lentil|banana|amaranth|hazelnut|tiger ?nut|chestnut');
const GLUTEN: FoodGroup = {
  blocked: [
    'gluten', 'wheat', 'flour', 'bread', 'breadcrumb', 'breadstick', 'flatbread', 'shortbread', 'gingerbread', 'cornbread', 'panko', 'pasta', 'spaghetti', 'linguine', 'linguini', 'fettuccine',
    'penne', 'macaroni', 'lasagna', 'lasagne', 'tagliatelle', 'pappardelle', 'rigatoni', 'fusilli', 'farfalle', 'orecchiette', 'ziti', 'bucatini', 'capellini',
    'angel hair', 'orzo', 'ravioli', 'tortellini', 'cannelloni', 'gnocchi', 'noodle', 'ramen', 'udon', 'soba', 'couscous', 'cous cous', 'bulgur', 'bulgar', 'seitan', 'barley',
    'rye', 'spelt', 'farro', 'kamut', 'semolina', 'durum', 'freekeh', 'triticale', 'einkorn', 'emmer', 'malt', 'beer', 'lager', 'stout', 'soy sauce', 'soya sauce', 'shoyu',
    'teriyaki', 'hoisin', 'oyster sauce', 'ponzu', 'bun', 'baguette', 'ciabatta', 'sourdough', 'brioche', 'naan', 'pita', 'pitta', 'roti', 'chapati', 'paratha', 'focaccia',
    'bagel', 'croissant', 'crouton', 'phyllo', 'filo', 'wonton', 'gyoza', 'matzo', 'matzah', 'pretzel', 'muesli', 'english muffin', 'weetabix', 'tempura', 'roux', 'cheeseburger', 'hamburger',
  ],
  blockedInIngredients: [
    'toast', 'dough', 'batter', 'pastry', 'pizza', 'pizza crust', 'pie crust', 'cracker', 'tortilla', 'wrap', 'cake', 'cookie', 'biscuit', 'brownie', 'muffin', 'scone', 'waffle',
    'pancake', 'pancake mix', 'dumpling', 'spring roll', 'egg roll', 'cereal', 'granola', 'sandwich', 'graham', 'ladyfinger', 'bran', 'burrito',
  ],
  unverified: [
    'oat', 'oatmeal', 'porridge', 'oat flour', 'stock', 'broth', 'bouillon', 'stock cube', 'gravy', 'bbq sauce', 'barbecue sauce', 'curry paste', 'curry sauce', 'miso', 'taco shell',
    'seasoning', 'spice mix', 'sausage', 'meatball', 'patty', 'salad dressing', 'marinade', 'worcestershire', 'chocolate', 'protein powder', 'protein bar', 'energy bar', 'tempeh', 'falafel',
    'tortilla chip', 'nacho', 'balsamic glaze', 'enchilada sauce', 'gochujang', 'black bean sauce', 'doubanjiang', 'stir fry sauce', 'surimi', 'crab stick', 'vegan bacon', 'vegan sausage',
    'vegan chicken', 'vegan mince', 'liquid smoke', 'licorice', 'ice cream', 'soup', 'hash brown', 'chip', 'crisp',
  ],
  safe: [
    `${GF_FLOUR} (?:flour|bread|tortilla|cracker|noodle|pasta|wrap|cake)s?`,
    `${ANY_OF('zucchini|courgette|glass|cellophane|shirataki|konjac|kelp|sweet potato|mung bean|squash|carrot|cucumber|kohlrabi|hearts of palm|butternut squash')} (?:noodle|spaghetti|pasta)s?`,
    'spaghetti squash', '(?:lettuce|collard|cabbage|rice paper) wraps?', '(?:ground |freshly ground )?(?:salt|pepper) seasoning', 'corn tortilla(?! chip)s?',
    'coconut chips?', 'crisp(?:y)? (?:apple|lettuce|green)s?',
  ],
  qualifiers: ['gluten free', 'gf', 'tamari'],
};
const NUTS: FoodGroup = {
  blocked: [
    'nut', 'peanut', 'groundnut', 'almond', 'cashew', 'walnut', 'pecan', 'hazelnut', 'filbert', 'pistachio', 'macadamia', 'pine nut', 'chestnut', 'tiger nut', 'praline', 'marzipan',
    'frangipane', 'satay', 'pesto', 'nougat', 'gianduja', 'amaretto', 'amaretti', 'baklava', 'dukkah', 'romesco', 'trail mix', 'nutella', 'macaron', 'korma', 'massaman',
  ],
  unverified: [
    'granola', 'muesli', 'chocolate', 'cereal', 'protein bar', 'energy bar', 'cookie', 'cake', 'brownie', 'mole', 'plant based milk', 'plant milk', 'non dairy milk', 'dairy free milk', 'vegan cheese',
    'vegan parmesan', 'vegan cream', 'vegan butter', 'vegan mozzarella', 'vegan feta', 'dairy free cheese', 'dairy free butter', 'curry paste', 'mixed seed', 'halva', 'gingerbread', 'biscuit',
  ],
  safe: ['water chestnuts?', 'rice cakes?', 'corn ?cakes?'],
  qualifiers: ['nut free'],
};
const SOY: FoodGroup = {
  blocked: ['soy', 'soya', 'soybean', 'tofu', 'tempeh', 'edamame', 'miso', 'tamari', 'shoyu', 'natto', 'teriyaki', 'hoisin', 'ponzu', 'yuba', 'okara', 'tvp'],
  unverified: ['chocolate', 'oyster sauce', 'stock cube', 'bouillon', 'gochujang', 'stir fry sauce', 'vegan', 'plant based', 'margarine', 'protein powder', 'protein bar', 'worcestershire'],
  qualifiers: ['soy free', 'soya free'],
};
const SESAME: FoodGroup = {
  blocked: ['sesame', 'tahini', 'hummus', 'houmous', 'zaatar', 'dukkah', 'halva', 'gomasio', 'benne', 'baba ganoush', 'furikake', 'everything bagel'],
  unverified: ['falafel', 'bun', 'burger bun', 'bagel', 'cracker', 'granola'],
  qualifiers: ['sesame free'],
};
const ALCOHOL: FoodGroup = {
  blocked: [
    'alcohol', 'wine', 'beer', 'lager', 'ale', 'stout', 'rum', 'vodka', 'gin', 'tequila', 'brandy', 'bourbon', 'whiskey', 'whisky', 'sake', 'mirin', 'sherry', 'marsala', 'madeira', 'liqueur',
    'cognac', 'vermouth', 'champagne', 'prosecco', 'kahlua', 'amaretto', 'cointreau', 'grand marnier', 'shaoxing', 'limoncello',
  ],
  blockedInIngredients: ['cider', 'port'],
  unverified: ['tiramisu'],
  safe: ['(?:red |white |rice |sherry |champagne )?(?:wine |cider |sherry |champagne )?vinegars?', 'apple cider vinegar', 'ginger ale', 'ginger beer'],
  qualifiers: ['alcohol free', 'non alcoholic', 'nonalcoholic', 'halal', 'dealcoholized'],
};
const PORK_GROUP: FoodGroup = {
  blocked: PORK,
  unverified: ['sausage', 'hot dog', 'hotdog', 'frankfurter', 'meatball', 'mince', 'marshmallow', 'gummy', 'refried bean', 'cold cut', 'collagen', 'suet'],
  safe: [`${ANY_OF('turkey|beef|chicken|duck|lamb|salmon|coconut|tempeh|mushroom|carrot')} (?:bacon|ham|pepperoni|salami|chorizo|sausage|hot dog|meatball|mince|gelatin|gelatine|bratwurst)s?`],
  qualifiers: [...VEGGIE, 'halal', 'kosher', 'pork free'],
};
const KOSHER_EXTRA: FoodGroup = {
  blocked: ['rabbit', 'catfish', 'eel', 'unagi', 'swordfish', 'monkfish', 'shark', 'caviar', 'blood'],
  safe: ['blood oranges?'],
  qualifiers: [...VEGGIE, 'kosher'],
};
const HIGH_CARB: FoodGroup = {
  blocked: [],
  blockedInIngredients: [
    'sugar', 'honey', 'syrup', 'agave', 'molasses', 'jam', 'rice', 'pasta', 'spaghetti', 'linguine', 'penne', 'macaroni', 'fettuccine', 'orzo', 'noodle', 'bread', 'breadcrumb', 'panko', 'bun',
    'bagel', 'baguette', 'ciabatta', 'sourdough', 'pita', 'naan', 'tortilla', 'taco shell', 'dough', 'flour', 'cornstarch', 'corn', 'polenta', 'oat', 'oatmeal', 'granola', 'muesli', 'cereal',
    'quinoa', 'couscous', 'bulgur', 'barley', 'farro', 'potato', 'yam', 'bean', 'lentil', 'chickpea', 'hummus', 'banana', 'mango', 'grape', 'pineapple', 'date', 'raisin', 'juice concentrate',
    'cracker', 'cake', 'cookie', 'wrap',
  ],
  safe: [
    'cauliflower rice', 'rice (?:wine )?vinegars?', 'green beans?', '(?:almond|coconut|flaxseed|lupin) (?:flour|bread|tortilla|wrap)s?', 'sugar snap(?: pea)?s?', 'grape tomato(?:es)?', 'vanilla beans?',
    `${ANY_OF('zucchini|courgette|shirataki|konjac|kelp|hearts of palm')} (?:noodle|rice|pasta|spaghetti)s?`, 'spaghetti squash', '(?:lettuce|collard|cabbage) wraps?', 'cocoa beans?', 'coffee beans?',
  ],
  qualifiers: ['sugar free', 'keto', 'low carb', 'zero carb', 'unsweetened'],
};

const list = (...blocked: string[]): FoodGroup => ({ blocked });

/** What people type or tick under "excluded foods" (and in allergies), and everything it covers. */
const FOOD_CATEGORIES: Array<{ keys: string[]; groups: FoodGroup[] }> = [
  { keys: ['seafood'], groups: [FISH, SHELLFISH] },
  { keys: ['fish'], groups: [FISH] },
  { keys: ['shellfish', 'crustacean', 'mollusc', 'mollusk'], groups: [SHELLFISH] },
  { keys: ['shrimp', 'prawn'], groups: [list('shrimp', 'prawn', 'scampi')] },
  { keys: ['meat', 'animal product'], groups: [MEAT] },
  { keys: ['red meat'], groups: [PORK_GROUP, list('beef', 'steak', 'veal', 'lamb', 'mutton', 'venison', 'bison', 'brisket', 'sirloin', 'ribeye', 'rib eye', 'mince', 'meatball', 'hamburger', 'cheeseburger', 'pastrami', 'bresaola', 'jerky', 'bolognese')] },
  { keys: ['pork', 'pig'], groups: [PORK_GROUP] },
  { keys: ['beef'], groups: [list('beef', 'steak', 'veal', 'brisket', 'sirloin', 'ribeye', 'rib eye', 'mince', 'meatball', 'hamburger', 'cheeseburger', 'pastrami', 'bresaola', 'oxtail', 'jerky', 'bolognese')] },
  { keys: ['poultry'], groups: [list('poultry', 'chicken', 'turkey', 'duck', 'goose', 'quail')] },
  { keys: ['dairy', 'milk', 'lactose', 'casein', 'milk product', 'cow milk', 'cows milk'], groups: [DAIRY] },
  {
    keys: ['cheese'],
    groups: [{ ...DAIRY, blocked: DAIRY.blocked.filter(t => !['dairy', 'milk', 'butter', 'buttermilk', 'buttercream', 'cream', 'yogurt', 'yoghurt', 'ghee', 'whey', 'casein', 'caseinate', 'lactose', 'custard', 'skyr', 'kefir', 'creme', 'crema', 'fraiche', 'raita', 'gelato', 'dulce de leche', 'halfandhalf', 'nutella', 'milkshake', 'panna cotta', 'lassi', 'ganache', 'tzatziki', 'curd'].includes(t)), unverified: ['pesto'] }],
  },
  { keys: ['egg'], groups: [EGG] },
  { keys: ['gluten', 'wheat'], groups: [GLUTEN] },
  { keys: ['nut', 'tree nut', 'treenut'], groups: [NUTS] },
  { keys: ['peanut', 'groundnut'], groups: [{ blocked: ['peanut', 'groundnut', 'satay'], unverified: ['trail mix', 'granola', 'mixed nut', 'chocolate', 'energy bar', 'protein bar', 'massaman'], qualifiers: ['nut free', 'peanut free'] }] },
  { keys: ['soy', 'soya', 'soybean'], groups: [SOY] },
  { keys: ['sesame'], groups: [SESAME] },
  { keys: ['alcohol', 'wine'], groups: [ALCOHOL] },
  { keys: ['honey'], groups: [HONEY] },
  { keys: ['mayonnaise', 'mayo'], groups: [list('mayonnaise', 'mayo', 'aioli', 'remoulade', 'tartar sauce', 'coleslaw')] },
  { keys: ['mushroom', 'fungi'], groups: [list('mushroom', 'shiitake', 'portobello', 'portobella', 'cremini', 'porcini', 'chanterelle', 'enoki', 'morel', 'truffle')] },
  { keys: ['cilantro', 'coriander'], groups: [list('cilantro', 'coriander', 'pico de gallo', 'chimichurri', 'guacamole')] },
  { keys: ['olive'], groups: [{ blocked: ['olive', 'kalamata', 'tapenade', 'castelvetrano', 'puttanesca'], safe: ['olive oil'] }] },
  { keys: ['onion'], groups: [list('onion', 'shallot', 'scallion', 'pico de gallo')] },
  { keys: ['garlic'], groups: [{ blocked: ['garlic', 'aioli', 'tzatziki', 'hummus', 'pesto'], unverified: ['curry paste', 'marinara'] }] },
  { keys: ['tomato'], groups: [list('tomato', 'marinara', 'ketchup', 'salsa', 'passata', 'pizza sauce', 'pico de gallo', 'bolognese', 'arrabbiata', 'gazpacho', 'shakshuka', 'enchilada sauce')] },
  { keys: ['bell pepper', 'capsicum', 'sweet pepper', 'pepper'], groups: [list('bell pepper', 'capsicum', 'sweet pepper', 'red pepper', 'green pepper', 'yellow pepper', 'orange pepper', 'roasted pepper', 'pimento', 'fajita')] },
  { keys: ['eggplant', 'aubergine'], groups: [list('eggplant', 'aubergine', 'baba ganoush', 'moussaka', 'ratatouille')] },
  { keys: ['zucchini', 'courgette'], groups: [list('zucchini', 'courgette', 'ratatouille', 'zoodle')] },
  { keys: ['chickpea', 'garbanzo'], groups: [list('chickpea', 'garbanzo', 'hummus', 'falafel', 'gram flour', 'besan')] },
  { keys: ['corn', 'maize'], groups: [list('corn', 'sweetcorn', 'maize', 'polenta', 'cornmeal', 'cornstarch', 'cornflour', 'masa', 'grits', 'hominy', 'taco shell', 'tortilla chip', 'popcorn')] },
  { keys: ['arugula', 'rocket'], groups: [list('arugula', 'rocket')] },
  { keys: ['beet', 'beetroot'], groups: [list('beet', 'beetroot')] },
  { keys: ['citrus', 'citrus fruit'], groups: [list('citrus', 'lemon', 'lime', 'orange', 'grapefruit', 'yuzu', 'clementine', 'mandarin', 'tangerine')] },
  { keys: ['legume', 'pulse'], groups: [SOY, list('bean', 'lentil', 'chickpea', 'pea', 'peanut', 'hummus', 'falafel', 'dal', 'dahl', 'daal')] },
  { keys: ['nightshade'], groups: [list('tomato', 'potato', 'eggplant', 'aubergine', 'bell pepper', 'capsicum', 'chili', 'chilli', 'jalapeno', 'cayenne', 'paprika', 'salsa', 'marinara', 'ketchup')] },
  { keys: ['caffeine'], groups: [list('coffee', 'espresso', 'matcha', 'black tea', 'green tea', 'cola', 'guarana', 'energy drink')] },
  { keys: ['avocado'], groups: [list('avocado', 'guacamole')] },
  {
    keys: ['spicy food', 'spicy', 'spice', 'chili', 'chilli', 'chile', 'hot pepper', 'hot food'],
    groups: [{
      blocked: ['spicy', 'chili', 'chilli', 'chile', 'chilies', 'chillies', 'jalapeno', 'cayenne', 'sriracha', 'hot sauce', 'tabasco', 'harissa', 'gochujang', 'gochugaru', 'sambal', 'habanero', 'serrano', 'chipotle', 'red pepper flake', 'crushed red pepper', 'scotch bonnet', 'wasabi', 'buffalo sauce', 'arrabbiata', 'nduja', 'vindaloo', 'jerk seasoning'],
      unverified: ['curry paste', 'kimchi', 'taco seasoning', 'fajita seasoning', 'salsa'],
    }],
  },
];

const DIET_RULES: Array<{ match: RegExp; groups: FoodGroup[]; keto?: boolean; kosher?: boolean }> = [
  { match: /^(strict )?(vegan|plant based|whole food plant based)( diet)?$/, groups: [MEAT, FISH, SHELLFISH, DAIRY, EGG, HONEY] },
  { match: /^(lacto ovo |ovo lacto )?(vegetarian|veggie)( diet)?$/, groups: [MEAT, FISH, SHELLFISH] },
  { match: /^lacto vegetarian$/, groups: [MEAT, FISH, SHELLFISH, EGG] },
  { match: /^ovo vegetarian$/, groups: [MEAT, FISH, SHELLFISH, DAIRY] },
  { match: /^(pescatarian|pescetarian)( diet)?$/, groups: [MEAT] },
  { match: /^(keto|ketogenic)( diet)?$/, groups: [HIGH_CARB], keto: true },
  { match: /^(gluten free|coeliac|celiac|wheat free)( diet)?$/, groups: [GLUTEN] },
  { match: /^(dairy free|lactose free|milk free)( diet)?$/, groups: [DAIRY] },
  { match: /^(nut free|tree nut free)( diet)?$/, groups: [NUTS] },
  { match: /^halal( diet)?$/, groups: [PORK_GROUP, ALCOHOL] },
  { match: /^kosher( diet)?$/, groups: [PORK_GROUP, SHELLFISH, KOSHER_EXTRA], kosher: true },
];

/** Entries that place no limit on food. */
const NO_LIMIT = /^(none|no|nil|na|n a|nothing|no restrictions?|no dietary restrictions?|no conditions?|no allerg(y|ies)|healthy|omnivore|flexitarian|balanced|high protein|everything)$/;

/** Conditions that also rule out a food group. Every condition additionally needs a recipe made for it. */
const CONDITION_RULES: Array<{ match: RegExp; groups: FoodGroup[] }> = [
  { match: /\b(coeliac|celiac|gluten|wheat)\b/, groups: [GLUTEN] },
  { match: /\b(lactose|dairy|milk|casein|galactosemia)\b/, groups: [DAIRY] },
  { match: /\b(nuts?|peanuts?|tree ?nuts?|almonds?|cashews?|walnuts?|hazelnuts?)\b/, groups: [NUTS] },
  { match: /\beggs?\b/, groups: [EGG] },
  { match: /\b(fish|seafood)\b/, groups: [FISH] },
  { match: /\b(shellfish|seafood|crustaceans?|shrimps?|prawns?|molluscs?)\b/, groups: [SHELLFISH] },
  { match: /\bsoya?\b/, groups: [SOY] },
  { match: /\bsesame\b/, groups: [SESAME] },
  { match: /\balpha gal\b/, groups: [MEAT, DAIRY] },
];

// ---------------------------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------------------------

/** Lower-case words separated by single spaces; accents, apostrophes and punctuation removed. */
function normalizeText(text: unknown): string {
  return String(text ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2018\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Splits "Soy sauce (gluten-free) or tamari" into parts, so a label only vouches for its own food. */
function splitSegments(text: unknown): string[] {
  return String(text ?? '')
    .replace(/\bhalf\s*(?:-?and-?|&|n)\s*half\b/gi, 'halfandhalf') // one dairy product, not two parts
    .split(/[,;:/&+()[\].!?\n\u2013\u2014]|\b(?:or|and|with|plus)\b/i)
    .map(normalizeText)
    .filter(Boolean);
}

const termSource = (term: string) => {
  const t = term.replace(/ /g, ' ?');
  return /[^aeiou]y$/.test(term) ? `${t.slice(0, -1)}(?:y|ies)` : `${t}(?:es|s)?`;
};
const wordRegex = (sources: string[], flags = '') =>
  sources.length ? new RegExp(`\\b(?:${[...sources].sort((a, b) => b.length - a.length).join('|')})\\b`, flags) : null;

interface CompiledGroup {
  /** Tested on ingredients. */
  ingredient: RegExp | null;
  unverified: RegExp | null;
  /** Tested on the recipe name and steps. */
  prose: RegExp | null;
  safe: RegExp | null;
  qualifier: RegExp | null;
  onlyQualifier: RegExp | null;
  unverifiedQualifier: RegExp | null;
}

const compiledGroups = new WeakMap<FoodGroup, CompiledGroup>();
function compileGroup(group: FoodGroup): CompiledGroup {
  let c = compiledGroups.get(group);
  if (!c) {
    const qualifiers = group.qualifiers || [];
    c = {
      ingredient: wordRegex([...group.blocked, ...(group.blockedInIngredients || [])].map(termSource)),
      unverified: wordRegex((group.unverified || []).map(termSource)),
      prose: wordRegex(group.blocked.map(termSource), 'g'),
      safe: wordRegex(group.safe || [], 'g'),
      qualifier: wordRegex(qualifiers),
      onlyQualifier: qualifiers.length ? new RegExp(`^(?:certified |labelled |labeled |use |must be )*(?:${qualifiers.join('|')})(?: certified| variety| version| brand| style)*$`) : null,
      unverifiedQualifier: wordRegex([...qualifiers, ...(group.unverifiedQualifiers || [])]),
    };
    compiledGroups.set(group, c);
  }
  return c;
}

/** The word in an ingredient that breaks the rule, or null when the ingredient is fine. */
function findInIngredient(name: string, group: FoodGroup): { food: string; certain: boolean } | null {
  const c = compileGroup(group);
  const segments = splitSegments(name);
  for (let i = 0; i < segments.length; i++) {
    // "Butter (vegan)" and "pasta, gluten-free": a part that is only a label belongs to the part before it.
    const labelledAfter = !!c.onlyQualifier && i + 1 < segments.length && c.onlyQualifier.test(segments[i + 1]);
    if (labelledAfter || c.qualifier?.test(segments[i])) continue;
    const text = c.safe ? segments[i].replace(c.safe, ' | ') : segments[i];
    const hit = c.ingredient?.exec(text);
    if (hit) return { food: hit[0], certain: true };
    if (c.unverifiedQualifier?.test(segments[i])) continue;
    const maybe = c.unverified?.exec(text);
    if (maybe) return { food: maybe[0], certain: false };
  }
  return null;
}

/**
 * Looks for a blocked food in the name or steps that the ingredient list does not mention, such as
 * "finish with a knob of butter". Words that a passed ingredient explains are fine: with "oat milk"
 * on the list, "add the milk" means the oat milk.
 */
function findInProse(text: string, group: FoodGroup, ingredientText: string, isName: boolean): string | null {
  const c = compileGroup(group);
  if (!c.prose) return null;
  if (isName && c.qualifier?.test(normalizeText(text))) return null; // "Vegan Mac and Cheese"; its ingredients are checked anyway
  for (const segment of splitSegments(text)) {
    if (c.qualifier?.test(segment)) continue;
    const cleaned = c.safe ? segment.replace(c.safe, ' | ') : segment;
    for (const hit of cleaned.match(c.prose) || []) {
      const explained = [hit, hit.replace(/s$/, ''), hit.replace(/es$/, '')].some(w => wordRegex([termSource(w)])!.test(ingredientText));
      if (!explained) return hit;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Turning a profile into rules
// ---------------------------------------------------------------------------------------------

interface Rule { label: string; group: FoodGroup }
interface CompiledConstraints {
  rules: Rule[];
  keto: boolean;
  kosher: boolean;
  /** Diets and conditions that ingredients alone cannot prove safe. */
  uncheckable: string[];
}

const singular = (w: string) => w.replace(/ies$/, 'y').replace(/(sh|ch|x|o)es$/, '$1').replace(/([^su])s$/, '$1');

function rulesForExcludedFood(entry: string): Rule[] {
  const rules: Rule[] = [];
  const label = `excluded: ${entry}`;
  for (const part of splitSegments(entry)) {
    const food = part
      .replace(/\b(?:i am|im|no|not|avoid|allergic to|allergy to|allergy|allergies|intolerance|intolerant|to|any|all|kinds? of|raw|fresh|cooked|whole|dried)\b/g, ' ')
      .replace(/ +/g, ' ').trim();
    if (!food || NO_LIMIT.test(food)) continue;
    const key = singular(food);
    const category = FOOD_CATEGORIES.find(c => c.keys.includes(food) || c.keys.includes(key));
    if (category) rules.push(...category.groups.map(group => ({ label, group })));
    // Longer words also match inside compounds: "berries" covers strawberries, "melon" covers watermelon.
    else rules.push({ label, group: { blocked: [key.length >= 4 ? `\\w*${key}` : key] } });
  }
  return rules;
}

const compiledConstraints = new Map<string, CompiledConstraints>();
function compileConstraints(c: DietConstraints): CompiledConstraints {
  const cacheKey = JSON.stringify([c.dietary || [], c.dislikedIngredients || [], c.healthConditions || []]);
  const cached = compiledConstraints.get(cacheKey);
  if (cached) return cached;

  const result: CompiledConstraints = { rules: [], keto: false, kosher: false, uncheckable: [] };
  for (const diet of c.dietary || []) {
    const text = normalizeText(diet);
    if (!text || NO_LIMIT.test(text)) continue;
    const known = DIET_RULES.find(r => r.match.test(text));
    const without = text.match(/^(?:no (.+)|(.+) free)$/);
    if (known) {
      result.rules.push(...known.groups.map(group => ({ label: diet, group })));
      result.keto ||= !!known.keto;
      result.kosher ||= !!known.kosher;
    } else if (without) {
      result.rules.push(...rulesForExcludedFood(without[1] || without[2]));
    } else {
      result.uncheckable.push(text);
    }
  }
  for (const food of c.dislikedIngredients || []) result.rules.push(...rulesForExcludedFood(food));
  for (const condition of c.healthConditions || []) {
    const text = normalizeText(condition);
    if (!text || NO_LIMIT.test(text)) continue;
    result.uncheckable.push(text);
    for (const r of CONDITION_RULES) {
      if (r.match.test(text)) result.rules.push(...r.groups.map(group => ({ label: condition, group })));
    }
  }
  result.uncheckable = Array.from(new Set(result.uncheckable)).sort();
  if (compiledConstraints.size > 50) compiledConstraints.clear();
  compiledConstraints.set(cacheKey, result);
  return result;
}

// ---------------------------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------------------------

/** True when any diet, excluded food or condition limits what may be shown. */
export function hasDietLimits(constraints: DietConstraints): boolean {
  const c = compileConstraints(constraints);
  return c.rules.length > 0 || c.uncheckable.length > 0;
}

/** Diets and conditions that only a recipe generated for them can satisfy (never a built-in or shared one). */
export function getUncheckableLimits(constraints: DietConstraints): string[] {
  return compileConstraints(constraints).uncheckable;
}

const mealCache = new WeakMap<object, Map<CompiledConstraints, DietCheck>>();

export function checkMeal(meal: Meal, constraints: DietConstraints): DietCheck {
  const c = compileConstraints(constraints);
  if (c.rules.length === 0 && c.uncheckable.length === 0) return { ok: true };
  let results = mealCache.get(meal);
  if (!results) mealCache.set(meal, (results = new Map()));
  let result = results.get(c);
  if (!result) {
    if (results.size > 20) results.clear();
    results.set(c, (result = runCheck(meal, c)));
  }
  return result;
}

function runCheck(meal: Meal, c: CompiledConstraints): DietCheck {
  const fail = (reason: string): DietCheck => ({ ok: false, reason });
  const names = (Array.isArray(meal.ingredients) ? meal.ingredients : [])
    .map((i: any) => (typeof i === 'string' ? i : String(i?.name ?? '')))
    .filter(n => n.trim());
  if (names.length === 0) return fail('it has no ingredient list to check');

  for (const { label, group } of c.rules) {
    for (const name of names) {
      const hit = findInIngredient(name, group);
      if (hit) return fail(hit.certain ? `it contains ${hit.food} (${label})` : `"${hit.food}" can't be confirmed as safe (${label})`);
    }
  }
  const missing = c.uncheckable.find(u => !(meal.generatedFor || []).includes(u));
  if (missing) return fail(`it wasn't made for ${missing}`);

  const ingredientText = names.map(normalizeText).join(' | ');
  const steps = Array.isArray(meal.steps) ? meal.steps : [];
  for (const { label, group } of c.rules) {
    const inName = findInProse(meal.name, group, ingredientText, true);
    if (inName) return fail(`its name mentions ${inName} (${label})`);
    for (const step of steps) {
      const inStep = findInProse(String(step), group, ingredientText, false);
      if (inStep) return fail(`its steps use ${inStep} (${label})`);
    }
  }
  if (c.kosher && names.some(n => findInIngredient(n, MEAT)?.certain) && names.some(n => findInIngredient(n, DAIRY)?.certain)) {
    return fail('it mixes meat and dairy (Kosher)');
  }
  if (c.keto && typeof meal.carbsGrams === 'number' && meal.carbsGrams > 20) return fail('it is too high in carbs (Keto)');
  return { ok: true };
}

export function isMealSafe(meal: Meal, constraints: DietConstraints): boolean {
  return checkMeal(meal, constraints).ok;
}

export function filterSafeMeals<T extends Meal>(meals: T[], constraints: DietConstraints): T[] {
  return hasDietLimits(constraints) ? meals.filter(m => isMealSafe(m, constraints)) : meals;
}

/** For single foods, such as a suggested swap or a pantry staple. */
export function isIngredientSafe(name: string, constraints: DietConstraints): boolean {
  return !compileConstraints(constraints).rules.some(r => findInIngredient(name, r.group));
}

const DIET_LABELS = ['Vegan', 'Vegetarian', 'Pescatarian', 'Gluten-Free', 'Dairy-Free', 'Nut-Free', 'Halal', 'Kosher', 'Keto'];

/** Removes diet labels ("vegan" tag, "Vegan ..." in the name) that the ingredients do not support. */
export function removeFalseDietLabels(meal: Meal): Meal {
  let { name, tags } = meal;
  for (const label of DIET_LABELS) {
    const key = normalizeText(label);
    const inName = new RegExp(`\\b${label.replace('-', '[- ]?')}\\b\\s*`, 'gi');
    const tagged = tags.some(t => normalizeText(t) === key);
    if (!tagged && !inName.test(name)) continue;
    if (isMealSafe(meal, { dietary: [label] })) continue;
    tags = tags.filter(t => normalizeText(t) !== key);
    name = name.replace(inName, '').trim() || meal.name;
  }
  return name === meal.name && tags === meal.tags ? meal : { ...meal, name, tags };
}
