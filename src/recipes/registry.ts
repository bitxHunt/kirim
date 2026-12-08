import type { Recipe } from "./types.js";
import { workdayRecipe } from "./workday/recipe.js";

/** Every supported portal. Add new recipes here. */
export const recipes: readonly Recipe[] = [workdayRecipe];

export function recipeFor(url: URL | undefined): Recipe | undefined {
  return url ? recipes.find((recipe) => recipe.matches(url)) : undefined;
}
