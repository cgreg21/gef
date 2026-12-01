<Flex direction="column" gap="12" margin-top="20">
  <GefSectionHeader title="Recipes" description="Browse a small recipe collection. Search by title or ingredient and filter by category." />
  <GefSearchInput placeholder="Search recipes or ingredients" [value]="query.get()" (valueChange)="query.set($event)" />
  <Flex direction="row" gap="8">
    @for (item of categories; track item) {
      <GefButton [label]="item" [disabled]="category.get() === item" (clicked)="category.set(item)" />
    }
  </Flex>
  <Flex direction="row" gap="16">
    <Flex direction="column" gap="8">
      @for (recipe of filteredRecipes; track recipe.id) {
        <GefButton [label]="recipe.title" [disabled]="selected?.id === recipe.id" (clicked)="select(recipe.id)" />
      } @empty {
        <GefLabel text="No recipes match your search." />
      }
    </Flex>
    <GtkScrolledWindow [min-content-height]="400" hexpand="true" vexpand="true">
      <Flex direction="column" gap="8">
        @if (selected) {
          <GefLabel [text]="selected.title" />
          <GefLabel [text]="selected.category + ' / ' + selected.minutes + ' minutes / ' + selected.servings + ' servings'" />
          <GefLabel text="Ingredients" />
          @for (ingredient of selected.ingredients; track ingredient) {
            <GtkLabel [label]="ingredient" [wrap]="true" [xalign]="0" />
          }
          <GefLabel text="Steps" />
          @for (step of selected.steps; track step; let i = $index) {
            <GtkLabel [label]="(i + 1) + '. ' + step" [wrap]="true" [xalign]="0" />
          }
        }
      </Flex>
    </GtkScrolledWindow>
  </Flex>
</Flex>
