import fs from 'node:fs';

const commitMsgFile = process.argv[2];

if (!commitMsgFile) {
  console.error('Error: Commit message file is missing.');
  process.exit(1);
}

const commitMessage = fs.readFileSync(commitMsgFile, 'utf8').trim();

const lines = commitMessage.split(/\r?\n/);
const subject = lines[0].trim();

// Conventional Commits
const conventionalCommitRegex =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9][a-z0-9._/-]*\))?(!)?: (.+)$/i;

// Jira issue key
const jiraIssueKeyRegex = /\b[A-Z][A-Z0-9_]*-\d+\b/;

// Validate structure
const conventionalMatch = subject.match(conventionalCommitRegex);

if (!conventionalMatch) {
  console.error('\nInvalid commit message!');
  console.error('\nExpected format:');
  console.error('  <type>[optional scope][!]: <description>');

  console.error('\nAllowed types:');
  console.error(
    '  feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert',
  );

  console.error('\nExamples:');
  console.error('  feat: TEMPLATE-001 add authentication');
  console.error('  feat(auth): TEMPLATE-001 implement login');
  console.error('  fix(roles): TEMPLATE-002 resolve role issue');

  process.exit(1);
}

// Validate Jira issue key
const description = conventionalMatch[4];

if (!jiraIssueKeyRegex.test(description)) {
  console.error('\nMissing Jira issue key in commit message!');
  console.error('\nExpected format:');
  console.error('  <type>(<scope>): <JIRA-KEY> <description>');

  console.error('\nExamples:');
  console.error('  feat: TEMPLATE-001 add authentication');
  console.error('  fix(auth): TEMPLATE-002 resolve login issue');

  process.exit(1);
}

// Validate BREAKING CHANGE footer
const breakingChangeFooterRegex = /^BREAKING CHANGE: .+$/;

const breakingChangeFooters = lines.filter((line) =>
  /^BREAKING CHANGE:/i.test(line.trim()),
);

for (const footer of breakingChangeFooters) {
  if (!breakingChangeFooterRegex.test(footer.trim())) {
    console.error('\nInvalid BREAKING CHANGE footer!');
    console.error(
      "The footer must use uppercase BREAKING CHANGE followed by ': ' and a description.",
    );

    process.exit(1);
  }
}

const hasBreakingChangeMarker = Boolean(conventionalMatch[3]);
const hasBreakingChangeFooter = breakingChangeFooters.length > 0;

if (hasBreakingChangeMarker && hasBreakingChangeFooter) {
  console.log('Both ! and BREAKING CHANGE footer are present. This is valid.');
}

console.log('Commit message is valid.');
console.log('Conventional Commits: passed.');
console.log('Jira issue key: passed.');
