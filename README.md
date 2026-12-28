# Diet Plan App

Describe how you eat in plain words. Get up to a week of everyday Indian meals that fits your calories, protein, budget and allergies, with recipes and a shopping list.

> "Vegetarian, 1,800 calories, high protein, no peanuts, under ₹250 a day"

Everything runs in the browser. There is no server and no account.

## How it works

| Step | Done by |
|---|---|
| Understand the request | A keyword reader, with a small fine-tuned language model in training |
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

[`training/`](training/) fine-tunes [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) (Apache 2.0) with a plain PyTorch loop. [`make_data.py`](training/make_data.py) generates the training requests in English and Hinglish. The [test set](training/test.jsonl) is 60 separately written requests. Training runs in [GitHub Actions](.github/workflows/train.yml).

Results will be added when the first training run is finished. The keyword reader gets 51 of 60 test requests completely right, and that is the score to beat.

## Limits

- For healthy adults only. It is not medical advice, and not for children, pregnancy, eating disorders or conditions such as diabetes or kidney disease. It won't plan below 1,400 kcal a day.
- With a serious allergy, check every label. Packaged spices, especially hing, often contain wheat.
- Nutrition is for raw ingredients, and real cooking varies.
- The recipes and the test set were written with AI help and have not been reviewed by a dietitian.

## Credits

Nutrition data: U.S. Department of Agriculture, FoodData Central (SR Legacy), public domain.
