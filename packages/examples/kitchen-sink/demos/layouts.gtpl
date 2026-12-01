<Flex direction="column" gap="16" margin-top="20">
  <GefSectionHeader title="Layout patterns" description="GEF components can be nested alongside native GTK widgets." />
  <Flex direction="row" gap="12">
    <Sidebar>
      <GtkButton label="Overview" />
      <GtkButton label="Preferences" />
      <GtkButton label="Extensions" />
    </Sidebar>
    <Flex direction="column" gap="8">
      <GtkLabel label="Main content" xalign="0" />
      <GtkLabel label="A content area can combine nested layouts." xalign="0" />
      <Grid columns="2" gap="8">
        <GtkButton label="General" />
        <GtkButton label="Appearance" />
        <GtkButton label="Network" />
        <GtkButton label="About" />
      </Grid>
    </Flex>
  </Flex>
  <GefLabel text="Distribute free space in a row" />
  <GefSelect [options]="modes" [value]="justify.get()" (selectedChange)="justify.set($event)" />
  <Flex direction="row" [justify]="justify.get()" gap="12">
    <GefLabel text="First" />
    <GefLabel text="Second" />
    <GefLabel text="Third" />
  </Flex>
  <GefLabel text="The second button receives twice as much extra space" />
  <Flex gap="8">
    <GtkButton label="Files" grow="1" />
    <GtkButton label="Details" grow="2" />
  </Flex>
  <GefLabel text="Resize the window to wrap these topics" />
  <Flex wrap="true" gap="8">
    <GefLabel text="Appearance" />
    <GefLabel text="Keyboard shortcuts" />
    <GefLabel text="Notifications" />
    <GefLabel text="Accessibility" />
  </Flex>
  <GtkSeparator orientation="horizontal" />
  <GtkLabel label="Progress and values" xalign="0" />
  <GtkProgressBar fraction="0.65" show-text="true" text="65%" />
  <GtkScale value="0.4" />
</Flex>