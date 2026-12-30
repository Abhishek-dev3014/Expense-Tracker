// Run once on FinTrack's target database before enabling statement imports in Production.
// Both indexes are additive. The date index is shared with the journal.
db.transactions.createIndex({user: 1, date: -1}, {name: "user_date"});
db.transactions.createIndex({user: 1, statementReference: 1}, {name: "user_statement"});
