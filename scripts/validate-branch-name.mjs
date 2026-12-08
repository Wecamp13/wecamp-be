const branchName = process.argv[2];

if (!branchName) {
  console.error("Error: Branch name is missing.");
  process.exit(1);
}

// cc types
const allowedTypes = [
  "feat",
  "fix",
  "docs",
  "style",
  "refactor",
  "perf",
  "test",
  "build",
  "ci",
  "chore",
  "revert",
];

// Protected branches
const allowedBranches = ["main", "develop"];

// Jira issue key: [A-Z][A-Z0-9_]*-<number>
// Description: lowercase letters, numbers, and hyphens
const branchRegex =
  /^([a-z]+)\/([A-Z][A-Z0-9_]*-\d+)-([a-z0-9]+(?:-[a-z0-9]+)*)$/;

// Allow protected branches
if (allowedBranches.includes(branchName)) {
  console.log("Branch name is valid.");
  process.exit(0);
}

const match = branchName.match(branchRegex);

if (!match) {
  console.error("\nInvalid branch name!");
  console.error("\nExpected format:");
  console.error("  <type>/<JIRA-KEY>-<short-description>");

  console.error("\nExamples:");
  console.error("  feat/TEMPLATE-001-add-authentication");
  console.error("  fix/TEMPLATE-002-resolve-role-issue");
  console.error("  chore/TEMPLATE-003-configure-husky");

  process.exit(1);
}

const [, type] = match;

// Validate branch type
if (!allowedTypes.includes(type)) {
  console.error(`\nInvalid branch type: "${type}"`);

  console.error("\nAllowed types:");
  console.error(`  ${allowedTypes.join(", ")}`);

  process.exit(1);
}

console.log("Branch name is valid.");
console.log("Branch type: passed.");
console.log("Jira issue key: passed.");
console.log("Short description: passed.");
