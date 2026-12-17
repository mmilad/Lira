class Box {
  raw = 0;
  get value(): number { return this.raw; }
  set value(next: number) { this.raw = next; }

  reader(offset: number) {
    return () => this.value + offset;
  }
}
