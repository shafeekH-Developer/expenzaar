const { toPaise, toDate, monthRange } = require("../src/money");

describe("toPaise", () => {
  test.each([
    ["40", 4000],
    ["40.5", 4050],
    ["40.50", 4050],
    ["0.05", 5],
    [" 12 ", 1200],
    [499.5, 49950],
  ])("accepts %p", (input, expected) => {
    expect(toPaise(input)).toBe(expected);
  });

  test.each(["", "abc", "-5", "1.234", "4,0", "1e3", "0", "0.00", null, undefined, {}, [], true, "9999999999"])(
    "refuses %p",
    (input) => {
      expect(toPaise(input)).toBeNull();
    }
  );

  test("allows zero only when asked", () => {
    expect(toPaise("0", { allowZero: true })).toBe(0);
  });
});

describe("toDate", () => {
  test("accepts real dates, including 29 Feb in a leap year", () => {
    expect(toDate("2026-12-09")).toBe("2026-12-09");
    expect(toDate("2028-02-29")).toBe("2028-02-29");
  });

  test.each(["2026-02-30", "2027-02-29", "2026-13-01", "26-12-09", "2026/12/09", "1999-01-01", "", null, 20261209])(
    "refuses %p",
    (input) => {
      expect(toDate(input)).toBeNull();
    }
  );
});

describe("monthRange", () => {
  test("gives the first day and the first day of the next month", () => {
    expect(monthRange("2026-12")).toEqual({ start: "2026-12-01", end: "2027-01-01" });
    expect(monthRange("2026-02")).toEqual({ start: "2026-02-01", end: "2026-03-01" });
  });

  test.each(["2026-00", "2026-13", "2026-1", "December", "", null])("refuses %p", (input) => {
    expect(monthRange(input)).toBeNull();
  });
});