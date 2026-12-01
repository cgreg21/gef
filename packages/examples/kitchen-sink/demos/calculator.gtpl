<Flex direction="column" gap="12" margin-top="20">
  <GefSectionHeader title="Calculator" description="Basic arithmetic with finite decimal numbers. Use a dot for decimals; scientific notation is supported." />
  <GefLabel text="First number" />
  <GefInput placeholder="12" [value]="left.get()" (valueChange)="left.set($event)" />
  <GefLabel text="Operation" />
  <GefSelect [options]="operations" [value]="operation.get()" (selectedChange)="setOperation($event)" />
  <GefLabel text="Second number" />
  <GefInput placeholder="3" [value]="right.get()" (valueChange)="right.set($event)" />
  <Flex direction="row" gap="8">
    <GefButton label="Calculate" (clicked)="calculate()" />
    <GefButton label="Clear" (clicked)="clear()" />
  </Flex>
  <GefLabel text="Result" />
  <GefLabel [text]="result.get()" />
  <GefLabel [text]="error.get()" />
</Flex>
