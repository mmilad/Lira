export const examples = {
  "Shipping rates": `module shipping

define function shippingCost(total: number) -> number
  define constant baseFee = 5

  if total >= 100
    return 0
  if total >= 50
    return baseFee * 0.5

  return baseFee

define function isFree(total: number) -> boolean
  return shippingCost(total) == 0`,
  "Addition": `module math

define function sum(x: number, y: number) -> number
  return x + y`,
  "Greeting": `module greetings

define function greet(name: string) -> string
  return "Hello, " + name`,
  "List total": `module cart

define function subtotal(prices: list[number]) -> number
  define variable total = 0

  for price in prices
    assign total = total + price

  return total`,
  "User class": `module users

define class User
  define public property name: string

  define constructor(name: string)
    set this.name = name

  define public method greet() -> string
    return "Hello, " + this.name`,
  "Input validation": `module payments

define function validate(amount: number) -> number
  if amount < 0
    throw "Amount cannot be negative"

  return amount`,
  "Blank module": "module example\n\n",
};
