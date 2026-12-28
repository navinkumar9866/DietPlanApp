# Diet Plan App

Describe how you eat in plain words. Get up to a week of everyday Indian meals that fits your calories, protein, budget and allergies, with recipes and a shopping list.

**[Try it in your browser](https://navinkumar9866.github.io/DietPlanApp/)**

> "Vegetarian, 1,800 calories, high protein, no peanuts, under ₹250 a day"

Everything runs in the browser. There is no server and no account.

## How it works

| Step | Done by |
|---|---|
| Understand the request | A small fine-tuned language model (optional download), or a keyword reader |
| Confirm the rules | You, in a short form |
| Choose dishes and portions | An optimizer ([HiGHS](https://highs.dev), mixed-integer programming) |
| Show what each dish adds | Numbers recalculated from the ingredients |

**The language model never writes the diet plan.** Small models get quantities wrong, so its only job is to turn a sentence into rules such as `diet=vegetarian; kcal=1800; avoid=peanut`. The optimizer does the maths. Diet and allergy rules remove dishes before planning starts, so a dish that breaks one can't be chosen.

If your rules can't all be met, the app tells you which one was missed and by how much.

## Run it

```bash
npm install
npm run dev     # open the address it prints
npm test
```

## The recipe knowledge base

[`kb/recipes.yaml`](kb/recipes.yaml) has 108 everyday dishes from across India: breakfasts, breads and rice, dals, sabzis, one-pot meals, chicken, fish, egg and mutton dishes, sides, snacks, drinks and fruit. Each has raw quantities for one portion, a short method, a region and a cooking time.

- **Nutrition is calculated, not typed in.** [`kb/ingredients.yaml`](kb/ingredients.yaml) links 86 of the 87 ingredients to USDA FoodData Central records. Paneer has no USDA record, so it uses typical label values. Ingredients marked `proxy` use the closest match.
- **Diet and allergy labels come from the ingredients**, so they can't disagree with the recipe.
- **Prices are rough estimates** in rupees per kg. You can edit them in the app.

To add a dish, add one entry to `kb/recipes.yaml` and run `npm run kb`.

## The language model

[`training/`](training/) fine-tunes [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) (Apache 2.0) with a plain PyTorch loop. [`make_data.py`](training/make_data.py) generates the training requests in English and Hinglish. Training runs in [GitHub Actions](.github/workflows/train.yml) on ordinary CPUs in 25 minutes. The 4-bit model is about 114 MB and is stored as a [release](https://github.com/navinkumar9866/DietPlanApp/releases/tag/model-v1).

Requests read completely right:

| Reader | [Test 1](training/test.jsonl) | [Test 2](training/test2.jsonl) | Things to avoid missed, both tests |
|---|---|---|---|
| Untuned model, shown 6 examples | 1 of 60 | not run | 32 of 32 (test 1 only) |
| Keyword reader | 51 of 60 | 32 of 60 | 13 of 70 |
| **Fine-tuned model** | **53 of 60** | **46 of 60** | **5 of 70** |

Test 1 was too close to call, so test 2 was written afterwards with more natural wording, before either reader was run on it. On the generated validation data the model scores 98%, which shows how much easier synthetic requests are than real wording.

The model still misses things. The app therefore combines its avoid list with the keyword reader's, and always asks you to confirm the rules. Typical mistakes: "seafood" without naming fish or prawns, numbers written as words, and "eggs yes, meat no" phrased in unusual ways.

To run the AI model locally, download `model.tar.gz` from the release and unpack it into `public/model/reader-1/`.

## Limits

- For healthy adults only. It is not medical advice, and not for children, pregnancy, eating disorders or conditions such as diabetes or kidney disease. It won't plan below 1,400 kcal a day.
- With a serious allergy, check every label. Packaged spices, especially hing, often contain wheat.
- Nutrition is for raw ingredients, and real cooking varies.
- The recipes and both test sets were written with AI help and have not been reviewed by a dietitian.

## Credits

Nutrition data: U.S. Department of Agriculture, FoodData Central (SR Legacy), public domain.

Language model: fine-tuned and converted from SmolLM2-135M-Instruct by Hugging Face, [Apache License 2.0](public/MODEL_LICENSE.txt).
