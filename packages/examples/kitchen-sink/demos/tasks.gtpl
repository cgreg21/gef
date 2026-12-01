<Flex direction="column" gap="12" margin-top="20">
  <GefSectionHeader title="Tasks" description="Add, edit, complete and filter tasks. This demonstration keeps its state in memory." />
  <Flex direction="row" gap="8">
    <GefInput placeholder="What needs to be done?" [value]="draft.get()" (valueChange)="draft.set($event)" />
    <GefButton label="Add task" (clicked)="add()" />
  </Flex>
  <Flex direction="row" gap="8">
    <GefButton label="All" [disabled]="filter.get() === 'all'" (clicked)="filter.set('all')" />
    <GefButton label="Active" [disabled]="filter.get() === 'active'" (clicked)="filter.set('active')" />
    <GefButton label="Completed" [disabled]="filter.get() === 'completed'" (clicked)="filter.set('completed')" />
  </Flex>
  <GefLabel [text]="summary" />
  <GefLabel [text]="error.get()" />
  <GtkScrolledWindow vexpand="true" [min-content-height]="240">
    <Flex direction="column" gap="8">
      @for (task of visibleTasks; track task.id) {
        <Flex direction="row" gap="8">
          <GefCheckbox [checked]="task.completed" (checkedChange)="toggle(task.id, $event)" />
          @if (editingId.get() === task.id) {
            <Flex direction="row" gap="8">
              <GefInput [value]="editDraft.get()" (valueChange)="editDraft.set($event)" />
              <GefButton label="Save task" (clicked)="saveEdit()" />
              <GefButton label="Cancel edit" (clicked)="cancelEdit()" />
            </Flex>
          } @else {
            <Flex direction="row" gap="8">
              <GefLabel [text]="task.title" />
              <GefButton label="Edit task" (clicked)="edit(task.id)" />
            </Flex>
          }
          <GefButton label="Delete task" (clicked)="remove(task.id)" />
        </Flex>
      } @empty {
        <GefLabel text="No tasks match this filter." />
      }
    </Flex>
  </GtkScrolledWindow>
</Flex>
