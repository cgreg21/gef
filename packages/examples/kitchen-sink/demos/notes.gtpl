<Flex direction="column" gap="12" margin-top="20">
  <GefSectionHeader title="Notes" description="Search and edit notes, then save them locally. Save or discard edits before choosing another note." />
  <Flex direction="row" gap="8">
    <GefSearchInput placeholder="Search notes" [value]="query.get()" (valueChange)="query.set($event)" />
    <GefButton label="New note" (clicked)="create()" />
  </Flex>
  <Flex direction="row" gap="16">
    <GtkScrolledWindow [min-content-width]="210" [min-content-height]="320">
      <Flex direction="column" gap="6">
        @for (note of filteredNotes; track note.id) {
          <GefButton [label]="note.title" [disabled]="selectedId.get() === note.id" (clicked)="select(note.id)" />
        } @empty {
          <GefLabel text="No notes match your search." />
        }
      </Flex>
    </GtkScrolledWindow>
    <Flex direction="column" gap="8" hexpand="true" vexpand="true">
      <GefInput placeholder="Note title" [value]="title.get()" (valueChange)="title.set($event)" />
      <GefTextArea [value]="body.get()" (valueChange)="body.set($event)" />
      <GefLabel [text]="dirty ? 'Unsaved changes' : 'No unsaved changes'" />
      <Flex direction="row" gap="8">
        <GefButton label="Save note" (clicked)="save()" />
        <GefButton label="Discard changes" [disabled]="!dirty" (clicked)="discard()" />
        <GefButton label="Delete note" [disabled]="selectedId.get() === null" (clicked)="remove()" />
      </Flex>
    </Flex>
  </Flex>
  <GefLabel [text]="status.get()" />
</Flex>
