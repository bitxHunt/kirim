import type { Recipe } from "./types.js";
import { talentConnectRecipe } from "./talentconnect/recipe.js";
import { workdayRecipe } from "./workday/recipe.js";

/** Every supported portal. Add new recipes here. */
export const recipes: readonly Recipe[] = [workdayRecipe, talentConnectRecipe];

export function recipeFor(url: URL | undefined): Recipe | undefined {
  return url ? recipes.find((recipe) => recipe.matches(url)) : undefined;
}
