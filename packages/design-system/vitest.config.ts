import { packageSuite } from "@storm/testing/Suites.ts"

export default packageSuite({
  name: "design-system",
  include: ["src/**/*.test.ts"],
  uncovered: ["**/*.d.ts", "src/avatars/sprites.ts", "src/test/**"]
})
