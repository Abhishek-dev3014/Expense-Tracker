package com.expensetracker.features.transaction.infrastructure;

import com.expensetracker.features.transaction.domain.Transaction;
import java.time.Instant;
import java.util.*;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

public interface TransactionRepository extends MongoRepository<Transaction, String> {
    List<Transaction> findByUserOrderByDateDesc(String user);

    Optional<Transaction> findByIdAndUser(String id, String user);

    long countByUser(String user);

    @Query(
            value = "{ 'user': ?0, 'date': { '$gte': ?1, '$lt': ?2 } }",
            fields = "{ 'title': 1, 'date': 1, 'amount': 1, 'statementReference': 1 }")
    List<Transaction> statementCandidates(String user, Instant start, Instant end);

    List<Transaction> findByUserAndStatementReferenceIn(String user, Collection<String> references);

    List<Transaction> findByUserAndIdIn(String user, Collection<String> ids);
}
