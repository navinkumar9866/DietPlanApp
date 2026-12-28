"""Generate synthetic requests with known answers. Usage: python make_data.py N SEED out.jsonl"""
import json, random, re, sys

N, SEED, OUT = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
R = random.Random(SEED)
c = R.choice

DIET = {
 "vegetarian": ["vegetarian", "veg", "veg only", "pure veg", "I'm vegetarian", "i am a vegetarian", "vegetarian food", "no meat, fish or eggs", "no non veg", "veg khana", "shakahari", "shudh shakahari", "I don't eat meat or eggs", "strictly vegetarian", "only veg food", "we are vegetarians", "veg meals", "no egg no meat", "lacto vegetarian", "meat and eggs are not allowed at home, dairy is ok", "sirf veg"],
 "vegan": ["vegan", "I'm vegan", "vegan diet", "plant based", "plant-based only", "no animal products", "no meat, eggs or dairy", "I turned vegan", "fully vegan food", "nothing from animals", "no milk no egg no meat", "vegan meals", "vegan khana"],
 "eggetarian": ["eggetarian", "veg but eggs are ok", "vegetarian plus eggs", "I eat eggs but not meat", "eggs yes, chicken no", "vegetarian who eats eggs", "no meat but eggs are fine", "only eggs, no meat or fish", "veg + egg", "anda chalega, chicken nahi", "I'm veg but I take eggs", "eggs allowed, no fish or meat", "ande khata hu, meat nahi", "ovo vegetarian", "I have eggs, never meat"],
 "jain": ["jain", "jain food", "I'm jain", "we follow jain diet", "jain meals", "jain khana", "no root vegetables, jain", "strict jain", "jain vegetarian", "pure jain food"],
 "any": ["non veg", "non-veg", "non vegetarian", "I eat everything", "I eat meat", "chicken and fish are fine", "I'm a non vegetarian", "not a vegetarian", "nonveg ok", "I eat chicken", "meat is ok", "chicken mutton sab chalega", "anything goes, I eat everything", "stopped being vegetarian, now I eat meat", "omnivore", "both veg and non veg", "egg and chicken are both fine"],
}
AVOID = {
 "peanut": ["peanuts", "peanut", "groundnuts", "moongfali", "mungfali"], "nuts": ["nuts", "tree nuts", "cashews", "almonds", "kaju badam", "cashew nuts", "walnuts and almonds"],
 "dairy": ["dairy", "milk", "milk products", "lactose", "milk and curd", "dairy products", "doodh"], "gluten": ["gluten", "wheat", "atta", "maida", "gehu", "wheat and maida"],
 "egg": ["eggs", "egg", "anda"], "soy": ["soy", "soya", "soya chunks", "tofu and soya", "soybean"], "fish": ["fish", "machli", "seafood fish"],
 "shellfish": ["prawns", "shellfish", "shrimp", "prawn", "crab and prawns", "jhinga"], "sesame": ["sesame", "til", "sesame seeds"], "mustard": ["mustard", "mustard oil", "sarson", "rai"],
 "onion": ["onion", "onions", "pyaz"], "garlic": ["garlic", "lahsun"], "potato": ["potato", "potatoes", "aloo"], "paneer": ["paneer", "cottage cheese"], "brinjal": ["brinjal", "baingan", "eggplant", "brinjals"],
 "okra": ["bhindi", "okra", "lady finger", "ladies finger"], "bitter_gourd": ["karela", "bitter gourd"], "bottle_gourd": ["lauki", "bottle gourd", "dudhi", "ghiya"], "ridge_gourd": ["turai", "ridge gourd", "tori"],
 "rice": ["rice", "chawal"], "tomato": ["tomato", "tomatoes", "tamatar"], "coconut": ["coconut", "nariyal"], "cauliflower": ["cauliflower", "gobi", "phool gobi"], "cabbage": ["cabbage", "patta gobi"],
 "spinach": ["spinach", "palak"], "capsicum": ["capsicum", "shimla mirch", "bell pepper"], "rajma": ["rajma", "kidney beans"], "besan": ["besan", "gram flour"], "pumpkin": ["pumpkin", "kaddu"],
 "beetroot": ["beetroot", "beets"], "ghee": ["ghee"], "sugar": ["sugar", "cheeni"], "milk": ["plain milk"], "peas": ["peas", "matar"], "carrot": ["carrot", "gajar"], "mutton": ["mutton", "goat meat"], "chicken": ["chicken"], "banana": ["banana", "bananas"],
}
MAJOR = ["peanut", "nuts", "dairy", "gluten", "egg", "soy", "fish", "shellfish", "sesame", "mustard"]
UNKNOWN = ["mushrooms", "broccoli", "strawberries", "pineapple", "cheese burst pizza", "kiwi"]
REGION = {
 "north": ["north indian", "punjabi", "Punjabi style", "Delhi style", "UP style", "kashmiri", "from Haryana", "north India", "Lucknow style", "himachali"],
 "south": ["south indian", "tamil", "kerala", "from Kerala", "andhra", "telugu", "karnataka", "udupi style", "from Chennai", "south India", "Tamil Nadu", "hyderabadi", "Mangalorean", "kannadiga food"],
 "west": ["gujarati", "maharashtrian", "marathi", "rajasthani", "goan", "from Mumbai", "west indian", "western India", "Pune style", "from Gujarat", "konkani"],
 "east": ["bengali", "odia", "bihari", "from Kolkata", "assamese", "east indian", "Odisha", "from Bihar", "eastern India", "bangali"],
}
WORDNUM = {1500: "fifteen hundred", 1600: "sixteen hundred", 1800: "eighteen hundred", 2000: "two thousand", 2500: "twenty five hundred", 2200: "twenty two hundred", 3000: "three thousand"}
def num(n):
    if n >= 1000 and R.random() < .2: return f"{n:,}"
    return str(n)
def kcal():
    n = c([1400,1450,1500,1550,1600,1650,1700,1750,1800,1850,1900,1950,2000,2050,2100,2150,2200,2250,2300,2400,2500,2600,2700,2800,2900,3000,3200,3400, R.randrange(1400,3500,10)])
    w = WORDNUM[n] if n in WORDNUM and R.random() < .3 else num(n)
    u = c([" calories"," kcal"," cal"," calorie"," cals","kcal"," calories a day"," kcal per day"," calories daily"])
    return c(["{}","around {}","about {}","{} diet","keep it to {}","target {}","I need {}","{} please","roughly {}","max {}","I'm eating around {}","{} chahiye","{} plan","my limit is {}"]).format(w+u), f"kcal={n}"
def protein():
    if R.random() < .45:
        return c(["high protein","lots of protein","protein rich","more protein","high in protein","need a lot of protein","protein heavy","high protien","zyada protein","extra protein","good amount of protein, high","I want high protein food"]), "protein=high"
    n = c([50,55,60,65,70,75,80,85,90,95,100,110,120,125,130,140,150])
    u = c(["g"," g"," grams"," gm","gms"," grams of"," g of","g of"])
    s = f"{n}{u} protein" if R.random() < .75 else f"protein {n}{u.replace(' of','')}"
    return c(["{}","at least {}","{} daily","need {}","minimum {}","{} per day","with {}","I want {}","{} chahiye"]).format(s), f"protein={n}"
def budget():
    if R.random() < .25:
        n = c([700,800,1000,1200,1400,1500,1600,1750,1800,2000,2100,2500,3000]); w = num(n)
        if n % 1000 == 0 and R.random() < .3: w = f"{n//1000} thousand"
        a = c(["₹{}","{} rupees","rs {}","{} rs","Rs. {}","{} INR"]).format(w)
        return c(["{} a week","{} per week","{} weekly","{} for the week","weekly budget {}","{}/week","we have {} for the week","hafte ka {}"]).format(a), f"budget={n}/week"
    n = c([80,90,100,120,130,140,150,160,170,180,200,220,225,240,250,260,275,280,300,320,350,375,400,450,500])
    a = c(["₹{}","{} rupees","rs {}","{} rs","Rs. {}","{} rupaye","Rs {}","{} INR"]).format(n)
    return c(["under {}","{} a day","{} per day","budget {}","budget is {}","max {}","{} daily","{}/day","less than {} daily","can spend {} a day","within {}","{} max","only {} per day","not more than {}","budget of {} a day","roz ka {}",f"{n} a day max, budget",f"budget {n}/day"]).format(a), f"budget={n}"
def avoid():
    k = c([1,1,1,2,2,3])
    keys = R.sample(MAJOR, k) if R.random() < .5 else R.sample(list(AVOID), k)
    words = [c(AVOID[x]) for x in keys]
    if R.random() < .12: words.insert(R.randrange(len(words)+1), c(UNKNOWN))
    j = ", ".join(words[:-1]) + c([" and "," or ",", "," aur "]) + words[-1] if len(words) > 1 else words[0]
    f = c(["no {}","allergic to {}","I'm allergic to {}","{} allergy","avoid {}","without {}","I hate {}","don't give me {}","I can't eat {}","{} intolerant","{} doesn't suit me","nothing with {}","{} nahi chahiye","{} se allergy hai","I don't like {}","please skip {}","keep {} out","doctor told me to avoid {}","my daughter is allergic to {}","{} makes me sick","remove {}","I cannot have {}","{} mat dena","{}-free","NO {}!!","every","every"])
    s = " ".join("no " + w for w in words) if f == "every" else f.format(j)
    return s, "avoid=" + ",".join(keys), keys
def goal():
    if R.random() < .6: return c(["lose weight","want to lose weight","weight loss","I'm trying to lose weight","fat loss","slim down","reduce weight","cutting","wajan kam karna hai","get lean","I want to reduce my belly","drop a few kilos","vajan ghatana hai"]), "goal=lose"
    return c(["gain weight","weight gain","bulking","want to put on weight","muscle gain","build muscle","I'm too thin, want to gain","wajan badhana hai","bulk up","gain muscle"]), "goal=gain"
def time():
    n = c([10,15,20,25,30,35,40,45])
    s = c([f"{n} minutes", f"{n} mins", f"{n} min", f"{n}min"]) if not (n == 30 and R.random() < .5) else c(["half an hour","half hour"])
    return c(["under {}","ready in {}","{} max","takes less than {}","quick, {}","I only get {} to cook","{} tops","within {}","not more than {} cooking","{} mein ban jaye","cook in {}"]).format(s), f"time={n}"
def region():
    k = c(list(REGION)); w = c(REGION[k])
    if w.startswith("from"): return c(["{}","I'm {}","we are {}"]).format(w), f"region={k}"
    return c(["{}","{} food","{} dishes","I like {} food","{} meals","{} khana","prefer {}","mostly {}"]).format(w), f"region={k}"
FILL = ["I love {}","I like {} a lot","{} is my favourite","{} is fine","I'm okay with {}","I enjoy {}","{} pasand hai"]
NOISE = ["hi","hello","please","I work in an office","for me and my wife","I'm 34 years old","I am 27","need simple home food","I walk every day","I go to the gym","budget is not an issue","no limit on money","I have 2 kids","something tasty","I'm 5 feet 8","I weigh 72 kg","thanks","not too spicy","I live in Bangalore","for my father","I get bored easily","easy recipes","I do yoga 3 times a week","ghar ka khana","I'm a student","busy schedule","I like spicy food","tasty but healthy"]
ORDER = ["diet","kcal","protein","budget","region","goal","avoid","time"]
def typo(s):
    if len(s) < 8: return s
    i = R.randrange(1, len(s)-2)
    if not (s[i].isalpha() and s[i+1].isalpha()): return s
    return c([s[:i]+s[i+1:], s[:i]+s[i+1]+s[i]+s[i+2:], s[:i]+s[i]+s[i:]])
def sample():
    parts, lab = [], {}
    n = c([0,1,1,2,2,2,3,3,3,4,4,5])
    kinds = R.sample(["diet","diet","kcal","protein","budget","avoid","avoid","region","goal","time"], n) if n else []
    d = None
    if "diet" in kinds:
        d = R.choices(list(DIET), [6,3,4,2,4])[0]; parts.append(c(DIET[d])); lab["diet"] = d
    for k in dict.fromkeys(kinds):
        if k == "diet": continue
        if k == "avoid":
            s, y, keys = avoid(); parts.append(s); lab[k] = y[6:]
            if R.random() < .15:
                o = c([x for x in AVOID if x not in keys]); parts.append(c(["but {} is fine","{} is ok","{} chalega"]).format(c(AVOID[o])))
        else:
            s, y = {"kcal":kcal,"protein":protein,"budget":budget,"region":region,"goal":goal,"time":time}[k]()
            parts.append(s); lab[k] = y.split("=")[1]
    if R.random() < .15: parts.append(c(FILL).format(c(AVOID[c([x for x in AVOID if x not in ("egg","fish","chicken","mutton","shellfish")])])))
    if R.random() < .3: parts.append(c(NOISE))
    if not parts: parts = [c(["make a diet plan","give me a meal plan","suggest food for this week","what should I eat","plan my meals","diet chart please","khana batao","healthy indian food plan"])]
    # keep "but X is fine" after the avoid phrase it belongs to
    glued = []
    for p in parts:
        if glued and p.startswith("but "): glued[-1] += " " + p
        else: glued.append(p)
    R.shuffle(glued)
    t = glued[0]
    for p in glued[1:]: t += c([", ",", ",", ",". "," and "," ","; ",". ",", also "," with "]) + p
    if R.random() < .25: t = c(["I want ","Need ","plan: ","give me ","Looking for ","Please make "]) + t
    if R.random() < .35: t = t.lower()
    elif R.random() < .5: t = t[0].upper() + t[1:]
    if R.random() < .3: t += c([".","!"," please"," thanks"])
    if R.random() < .15: t = re.sub(r"[A-Za-z]{6,}", lambda m: typo(m[0]) if R.random() < .3 else m[0], t)
    if "avoid" in lab:
        ks = lab["avoid"].split(","); lab["avoid"] = ",".join(ks)
    y = "; ".join(f"{k}={lab[k]}" for k in ORDER if k in lab) or "none"
    return {"t": t, "y": y}

test = {json.loads(l)["t"].lower() for l in open(__file__.replace("make_data.py", "test.jsonl"))}
seen, rows = set(), []
while len(rows) < N:
    s = sample()
    if s["t"].lower() in seen and R.random() < .97: continue
    if s["t"].lower() in test: continue
    seen.add(s["t"].lower()); rows.append(s)
with open(OUT, "w") as f:
    for r in rows: f.write(json.dumps(r, ensure_ascii=False) + "\n")
