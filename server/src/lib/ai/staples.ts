// "What does a person usually mean?" for everyday foods.
// One line per food:  words people type > must-have words ("a, b" = try a, else b) | default way it is eaten | words to avoid | words to prefer | grams per unit if the database has no measure
// A defaults list is drafted by hand; run `npm run ai:staples` to see what each line resolves to in YOUR database and fix the lines that point at the wrong food.
import type { Unit } from "./parseText.js";

export type Staple = {
  keys: string[];
  find: string[];
  alts: string[][]; // other ways the database may word it, tried after `find`
  deflt: string[];
  avoid: string[];
  prefer: string[];
  grams: Partial<Record<Unit, number>>;
};

const LINES = `
rice|white rice|steamed rice|boiled rice > rice white | cooked | flour noodle pudding bran vinegar wine cake cracker paper glutinous fried milk | long-grain regular | cup=158,bowl=240,plate=300,count=158,serving=158
brown rice > rice brown | cooked | flour noodle pudding bran vinegar cake cracker | long-grain | cup=195,bowl=290,count=195,serving=195
fried rice > rice fried | | | | cup=198,bowl=300,plate=350,count=198
pasta|noodle|spaghetti|macaroni|penne > pasta | cooked | sauce salad gluten dry canned | enriched | cup=140,bowl=220,plate=280,count=140
bread|white bread > bread white | | crumb stuffing pudding sticks croutons toasted | commercially | slice=28,count=28
whole wheat bread|wheat bread|brown bread > bread whole wheat | | crumb stuffing toasted | commercially | slice=28,count=28
toast > bread | toasted | crumb stuffing pudding french cinnamon | white | slice=25,count=25
bagel > bagel | | chips | plain | count=105
tortilla|wrap > tortilla flour | | chips | | count=49
oatmeal|porridge > oat | cooked | bran flour cookie bar dry babyfood | water | cup=234,bowl=250,serving=234
oat|rolled oat > cereal oat dry, oat | | bran flour cookie bar cooked babyfood instant | regular quick | cup=81,tbsp=5,bowl=45,serving=40
cereal|cornflake > cereal corn flakes | | bar | | cup=28,bowl=40
egg > egg whole | cooked | white yolk substitute salad sandwich omelet powder dried duck goose quail | hard-boiled | count=50,piece=50
egg white > egg white | raw | substitute dried powder salad omelet | fresh | count=33
egg yolk > egg yolk | raw | dried powder pastry filling salad | fresh | count=17
omelet|omelette > omelet | | ingredient ingredients | plain | count=100
scrambled egg > egg scrambled | | substitute | | count=61
powdered milk|milk powder|powder milk|dry milk|dried milk > milk dry | | reconstituted nonfat calcium | whole | tbsp=8,tsp=3,cup=128,scoop=25,serving=25
instant coffee|coffee powder|nescafe > coffee instant | not reconstituted | decaffeinated sweetened lightened | | tsp=2,tbsp=6,serving=2
milk|whole milk > milk whole | | chocolate dried condensed evaporated human goat buttermilk shake substitute fat-free soy almond oat yogurt strawberry flavored cocoa | 3.25% | cup=244,glass=244,bottle=500,count=244
skim milk|nonfat milk|fat free milk|skimmed milk > milk nonfat | | chocolate dried condensed evaporated human goat buttermilk shake yogurt strawberry flavored cocoa fruit | fluid | cup=245,glass=245
low fat milk|2% milk|2 milk|2 percent milk|semi skimmed milk > milk reduced | | chocolate dried condensed evaporated human goat buttermilk shake yogurt strawberry flavored cocoa | fluid | cup=244,glass=244
almond milk > almond milk | | | unsweetened | cup=240,glass=240
soy milk > soy milk | | | | cup=243,glass=243
yogurt|yoghurt > yogurt plain | | frozen drink | whole | cup=245,bowl=245,count=170,serving=170
greek yogurt|greek yoghurt > yogurt greek plain | | frozen drink | | cup=245,bowl=245,count=170,serving=170
cheese|cheddar cheese|cheddar > cheese cheddar | | sauce spread souffle pizza ravioli | | slice=28,count=28,cup=113
mozzarella > cheese mozzarella | | | whole | slice=28,count=28
cottage cheese > cheese cottage | | | | cup=226
cream cheese > cheese cream | | | | tbsp=14,count=14
butter > butter | | peanut almond cookie bean fish milk oil substitute whipped | salted | tbsp=14,tsp=5,count=5
olive oil > oil olive | | | salad | tbsp=13.5,tsp=4.5
oil|vegetable oil > oil vegetable | | | | tbsp=13.6,tsp=4.5
peanut butter > peanut butter | | cookie bar cup sandwich candy | smooth | tbsp=16,tsp=5,count=16
jam|jelly > jam | | | | tbsp=20,tsp=7
honey > honey | | | | tbsp=21,tsp=7
sugar > sugar granulated | | cane brown cookie | | tbsp=12.5,tsp=4.2
chicken|chicken breast|grilled chicken > chicken breast | cooked | fried breaded coated nugget patty sandwich soup canned babyfood ingredient | skin_not_eaten skinless roasted | count=172,serving=120,piece=172,cup=140
chicken thigh > chicken thigh | cooked | fried breaded coated babyfood | roasted | count=52,piece=52
chicken wing > chicken wing | cooked | fried breaded coated babyfood | roasted | count=34,piece=34
chicken drumstick|chicken leg > chicken drumstick | cooked | fried breaded coated babyfood | roasted | count=44,piece=44
ground beef|minced beef|beef mince|mince > beef ground | cooked | crumbles loaf sandwich pizza babyfood raw | 85% pan-broiled | cup=220,serving=85
steak|beef steak > beef steak | cooked | sandwich salisbury babyfood raw game bison ground ingredient | broiled sirloin | serving=170,count=170
beef > beef | cooked | ground game bison babyfood canned raw sandwich soup stew ingredient bacon jerky sausage | broiled roasted | serving=100
burger patty|beef patty > beef patty | cooked | sandwich babyfood | | count=85
hamburger|burger > hamburger | | | | count=110
hot dog|hotdog|frankfurter > hot dog, frankfurter | | babyfood canned | | count=45
bacon > bacon | cooked | bits substitute turkey bits salad | pan-fried | slice=8,count=8
ham > ham | | salad babyfood canned sandwich | sliced | slice=28,count=28
turkey|turkey breast > turkey breast | | babyfood canned ground | roasted | slice=28,serving=85
pork chop|pork > pork chop | cooked | babyfood canned cured | | count=120
lamb > lamb | cooked | babyfood canned | | serving=85
salmon > salmon | cooked | smoked canned patty loaf croquette babyfood sushi nugget salad ingredient | atlantic baked | serving=154,count=154
tuna > tuna light | | salad noodle babyfood fresh | canned water drained | can=113,count=113,serving=113
fish > fish | cooked | stick sandwich babyfood canned | cod tilapia | serving=120
shrimp|prawn > shrimp | cooked | breaded fried cocktail canned babyfood | | count=7,serving=85
tofu > tofu | | | firm raw | serving=126,cup=252
hummus > hummus | | | | tbsp=15,cup=246
black beans|black bean > bean black | cooked | babyfood sprouts canned | boiled | cup=172
kidney beans > bean kidney | cooked | babyfood canned | boiled | cup=177
chickpea|chickpeas|garbanzo > chickpea | cooked | babyfood flour canned | boiled | cup=164
lentil|lentils > lentil | cooked | babyfood sprouts soup | boiled | cup=198
apple > apple | raw | juice sauce dried pie candied babyfood chips cider crisp cobbler turnover | with skin | count=182,piece=182,cup=125
banana > banana | raw | dehydrated chips bread babyfood plantain cake fritter pudding | | count=118,piece=118,cup=150
orange > orange | raw | juice peel babyfood chicken sauce | commercial | count=131,piece=131,cup=180
mandarin|tangerine|clementine > mandarin | raw | juice canned | | count=88
grape > grape | raw | juice leaves jelly raisin wine | | cup=151,handful=50,count=5
strawberry > strawberry | raw | juice jam dried babyfood frozen | | cup=152,count=12,handful=75
blueberry > blueberry | raw | juice jam dried babyfood frozen pie muffin wild alaska | | cup=148,handful=70
raspberry > raspberry | raw | juice jam dried babyfood frozen | | cup=123,handful=60
berry|mixed berry|berry mix > blueberry | raw | juice jam dried babyfood frozen pie muffin wild alaska | | cup=148,handful=70,serving=75
watermelon > watermelon | raw | juice | | cup=152,slice=286,count=286
melon|cantaloupe > cantaloupe | raw | juice | | cup=177,slice=69,count=69
mango > mango | raw | juice dried babyfood nectar | | count=207,cup=165
pineapple > pineapple | raw | juice dried babyfood canned | | cup=165,slice=84,count=84
peach > peach | raw | juice dried babyfood canned nectar | | count=150,cup=154
pear > pear | raw | juice dried babyfood canned nectar | | count=178,cup=140
kiwi > kiwi | raw | juice dried | | count=69
avocado > avocado | raw | oil dip | | count=201,cup=150,slice=25
date > date | | | medjool | count=24
raisin > raisin | | cookie bread | seedless | cup=145,handful=40,tbsp=9
broccoli > broccoli | cooked | soup raab raw babyfood casserole | boiled | cup=156,count=156
carrot > carrot | raw | juice babyfood cake soup dehydrated | | count=61,cup=128
tomato > tomato | raw | juice sauce paste soup dried canned babyfood | red ripe | count=123,cup=180,slice=20
cucumber > cucumber | raw | pickle | with peel | count=300,cup=104,slice=7
lettuce|salad greens > lettuce | raw | | | cup=36,handful=20
salad|green salad|garden salad|side salad|mixed salad|house salad|tossed salad > lettuce salad including | | dressing | | cup=55,bowl=150,plate=200,count=150,serving=150
spinach > spinach | raw | canned frozen souffle | | cup=30,handful=30
potato > potato | baked | chips fried salad soup dried babyfood pancake sweet | flesh skin | count=173
sweet potato > sweet potato | baked | fries chips babyfood canned leaves | | count=114
french fries|fries > french fri | | | | serving=117,count=117
onion > onion | raw | rings fried soup dehydrated powder babyfood green spring welsh scallion | | count=110,cup=160,slice=14
mushroom > mushroom | raw | soup canned babyfood sauce | white | cup=70,count=18
bell pepper > pepper sweet | raw | hot chili sauce | red | count=119,cup=149
corn > corn sweet | cooked | chips bread meal oil babyfood canned | | count=90,cup=164
peas|pea > pea | cooked | babyfood soup split | green boiled | cup=160
green beans > bean snap | cooked | babyfood canned | green | cup=125
almond > almond | | butter milk oil paste flour candy chocolate | | handful=28,serving=28,count=1,cup=143,tbsp=9
walnut > walnut | | butter oil candy honey glazed candied coated | english | handful=28,serving=28,count=4,cup=117
cashew > cashew | | butter candy | | handful=28,serving=28,count=1,cup=137
peanut > peanut | | butter oil flour candy | | handful=28,serving=28,count=1,cup=146
pistachio > pistachio | | butter candy | | handful=28,serving=28,count=1
chia seed|chia > chia seed | | | dried | tbsp=12
coffee > coffee brewed | | instant decaf substitute | tap | cup=237,glass=237,count=237
tea > tea black brewed | | iced instant | tap | cup=237,glass=237,count=237
water > water | | mineral carbonated flavored | tap | cup=237,glass=237,bottle=500,count=237
orange juice|oj > juice orange | | concentrate frozen | | cup=248,glass=248,serving=248,count=248,bottle=450
apple juice > juice apple | | concentrate frozen | | cup=248,glass=248
roti canai|roti prata|prata|paratha|parotta > bread paratha | | frozen | | count=95,piece=95,serving=95,plate=190
nasi goreng|nasi goreng ayam|chicken fried rice > rice fried chicken, rice fried | | | | plate=350,count=350,serving=350,bowl=300,cup=198
mee goreng|mi goreng|fried noodles|lo mein > lo mein nfs, lo mein | | | | plate=300,count=300,serving=300,bowl=300,cup=200
milo|malted milk > milk malted | | dry mix not reconstituted | | glass=240,cup=240,count=240,mug=240
granola bar|cereal bar|muesli bar > granola bar | | coated chocolate peanut | plain hard | count=28,bar=28,piece=28,serving=28
donut|doughnut > doughnut cake plain, doughnut | | miniature | plain | count=60,piece=60,serving=60
smoothie|fruit smoothie > fruit smoothie nfs, fruit smoothie | | juice bottled light | nfs | count=350,glass=250,cup=245,bottle=450
cola|coke|soda|soft drink|coca cola|pepsi > carbonated cola, cola | | rum whiskey vodka liquor cocktail brandy gin tequila liqueur calorie reduced zevia | regular | can=368,glass=248,bottle=500,count=368
beer > beer | | non-alcoholic | regular | can=356,bottle=355,glass=355,count=355
wine > wine | | cooking | | glass=147,count=147
pizza|pizza slice|slice of pizza|cheese pizza > pizza cheese medium crust, pizza cheese | | frozen rolls stuffed topping no school white vegetables vegetable meat meats pepperoni sausage extra fruit | medium_crust | slice=107,count=107
french toast > french toast | | | | slice=65,count=65
pancake > pancake | | mix | plain | count=77,piece=77
waffle > waffle | | mix | plain | count=75,piece=75
cookie > cookie chocolate chip | | dough | | count=16,piece=16
chocolate|milk chocolate|chocolate bar|candy bar > candy milk chocolate, chocolate milk | | coated covered filled drink beverage cocoa mix powder syrup | | bar=43,count=10,piece=10,serving=43
ice cream > ice cream | | cone sandwich cake | vanilla | cup=132,scoop=66,bowl=200
cake > cake | | | | slice=80,count=80
chips|crisps|potato chips > potato chips | | | | handful=28,serving=28,count=28
popcorn > popcorn | | | air-popped | cup=8,bowl=24,handful=8
ketchup > ketchup | | | | tbsp=17,tsp=6
mayonnaise|mayo > mayonnaise | | | | tbsp=14
protein bar > protein bar | | | | bar=60,count=60
protein powder|whey protein|whey > whey protein | | | | scoop=30,count=30
`;

function parseLine(line: string): Staple {
  const [left, right = ""] = line.split(">");
  const [find = "", deflt = "", avoid = "", prefer = "", grams = ""] = right.split("|").map((s) => s.trim());
  const words = (s: string) => s.split(/\s+/).filter(Boolean);
  const estimates: Partial<Record<Unit, number>> = {};
  for (const pair of grams.split(",")) {
    const [unit, value] = pair.split("=");
    if (unit && value) estimates[unit.trim() as Unit] = Number(value);
  }
  const [primary = "", ...others] = find.split(",");
  return { keys: left.split("|").map((k) => k.trim().toLowerCase()), find: words(primary), alts: others.map(words).filter((a) => a.length > 0), deflt: words(deflt), avoid: words(avoid), prefer: words(prefer), grams: estimates };
}

export const STAPLES: Staple[] = LINES.split("\n")
  .map((l) => l.trim())
  .filter((l) => l && l.includes(">"))
  .map(parseLine);

// Keys are matched on the cleaned phrase, singular or as typed; the first line that lists the phrase wins
const INDEX = new Map<string, Staple>();
for (const staple of STAPLES) for (const key of staple.keys) if (!INDEX.has(key)) INDEX.set(key, staple);

// Every word used in a staple name, for spelling fixes ("chiken" -> "chicken")
export const STAPLE_WORDS: string[] = Array.from(new Set(STAPLES.flatMap((s) => s.keys.flatMap((k) => k.split(/\s+/))).filter((w) => /^[a-z]{3,}$/.test(w))));

export function findStaple(tokens: string[], phrase: string): Staple | null {
  return INDEX.get(tokens.join(" ")) ?? INDEX.get(phrase.toLowerCase()) ?? null;
}