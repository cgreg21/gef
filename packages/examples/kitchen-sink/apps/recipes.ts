import { signal } from '../../../runtime/src/index.js';

export interface Recipe {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly minutes: number;
  readonly servings: number;
  readonly ingredients: readonly string[];
  readonly steps: readonly string[];
}

const recipes: readonly Recipe[] = [
  {
    id: 'tomato-pasta', title: 'Tomato and basil pasta', category: 'Vegetarian', minutes: 25, servings: 2,
    ingredients: ['200 g pasta', '400 g chopped tomatoes', '2 cloves garlic', '1 tbsp olive oil', 'Fresh basil', 'Salt and pepper'],
    steps: ['Cook the pasta in salted boiling water according to the packet.', 'Chop the garlic and gently fry in olive oil for one minute.', 'Add the tomatoes and simmer for 15 minutes. Season to taste.', 'Drain the pasta, toss with the sauce and finish with basil.'],
  },
  {
    id: 'lentil-soup', title: 'Red lentil soup', category: 'Vegan', minutes: 35, servings: 4,
    ingredients: ['250 g red lentils', '2 carrots', '1 onion', '1 litre vegetable stock', '1 tsp cumin', '1 tbsp olive oil'],
    steps: ['Dice the onion and carrots.', 'Soften the vegetables in olive oil for five minutes.', 'Stir in the cumin and rinsed lentils, then add the stock.', 'Simmer for 25 minutes until tender. Blend if desired and season.'],
  },
  {
    id: 'apple-crumble', title: 'Apple crumble', category: 'Dessert', minutes: 45, servings: 4,
    ingredients: ['4 apples', '100 g plain flour', '60 g butter', '60 g sugar', '1 tsp cinnamon'],
    steps: ['Heat the oven to 180 C.', 'Peel and slice the apples into a baking dish. Sprinkle with cinnamon.', 'Rub the butter into the flour, then mix in the sugar.', 'Scatter the crumble over the apples and bake for 30 minutes until golden.'],
  },
];

export class RecipesApp {
  readonly recipes = recipes;
  readonly query = signal('');
  readonly category = signal('All');
  readonly selectedId = signal(recipes[0]!.id);
  readonly categories = ['All', ...new Set(recipes.map((recipe) => recipe.category))];

  get filteredRecipes(): readonly Recipe[] {
    const query = this.query.get().trim().toLowerCase();
    return this.recipes.filter((recipe) => (this.category.get() === 'All' || recipe.category === this.category.get())
      && [recipe.title, recipe.category, ...recipe.ingredients].join('\n').toLowerCase().includes(query));
  }

  get selected(): Recipe | undefined {
    return this.filteredRecipes.find((recipe) => recipe.id === this.selectedId.get()) ?? this.filteredRecipes[0];
  }

  select(id: string): void {
    if (this.filteredRecipes.some((recipe) => recipe.id === id)) this.selectedId.set(id);
  }
}
