package com.expensetracker.features.transaction.domain;

import com.expensetracker.shared.persistence.BaseDocument;
import com.fasterxml.jackson.annotation.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.TypeAlias;
import org.springframework.data.mongodb.core.index.*;
import org.springframework.data.mongodb.core.mapping.*;

@Getter
@Setter
@TypeAlias("transactions")
@Document("transactions")
@CompoundIndex(name = "user_date", def = "{'user': 1, 'date': -1}")
@CompoundIndex(name = "user_statement", def = "{'user': 1, 'statementReference': 1}")
@CompoundIndex(
        name = "user_reviewed_value",
        def = "{'user': 1, 'type': 1, 'spendingValue': 1, 'spendingValueReviewedAt': -1}")
public class Transaction extends BaseDocument {

    @Field(targetType = FieldType.OBJECT_ID)
    private String user;

    private String title;

    @Field(targetType = FieldType.DECIMAL128)
    private BigDecimal amount;

    private String type;
    private String category = "General";
    private String recurringScheduleId;
    @JsonIgnore private String quickAddFingerprint;
    @JsonIgnore private String statementFingerprint;
    @JsonIgnore private String statementReference;
    private String spendingValue;
    private Instant spendingValueReviewedAt;
    private double aiConfidence;
    private String categoryStatus = "manual";
    private List<CategoryCorrection> categoryHistory = new ArrayList<>();

    @org.springframework.data.annotation.Transient
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Boolean categoryRuleSaved;

    private Instant date;
    private List<SplitDetail> splitDetails = new ArrayList<>();
}
