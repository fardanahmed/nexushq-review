---
title: Amazon A2I is closed to new customers. What now?
description: Google has deprecated its review step too. What a person has to see when software reads documents, three ways to get there, and what each one leaves to you.
# Not decided yet: the page has to fit the new design first.
date: 2100-01-01
---

Software reads an invoice and says it is 64 % sure of the total. Somebody should look at that one number. Amazon and Google both had a ready step for this, and for a new project both are gone:

| Service                                                                                                                 | What its own page says                                                                     |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [Amazon Augmented AI](https://docs.aws.amazon.com/sagemaker/latest/dg/a2i-use-augmented-ai-a2i-human-review-loops.html) | No longer open to new customers. Existing ones can go on, and no new features are planned. |
| [Google Document AI, Human in the Loop](https://docs.cloud.google.com/document-ai/docs/deprecation)                     | Deprecated on 16 January 2024. The table names no replacement.                             |

In [Google's own forum](https://discuss.google.dev/t/hitl-alternative-human-in-the-loop/181104) somebody asked in February 2025 how their own people can check and correct what Document AI has read. There are three replies. One quotes an old page that names partners, and the other two want to know the same thing.

The readers are still there. What went away is the screen after them.

## What the step has to do

- **Show the page beside the value.** With the place marked, the person looks once and doesn't search.
- **Ask only for some fields.** The time goes where the mistakes are.
- **Have a limit for each kind of field.** [Microsoft says so too](https://devblogs.microsoft.com/foundry/content-understanding-confidence-grounding-hitl/), and adds that some fields should always go to a person.
- **Treat an empty field as a question.** Nothing found can mean nothing written, or that the reader missed it. On our six made-up forms Tesseract left four fields empty, and all four had something written in them.
- **Check a few of the sure ones.** On the same forms it read 24 parcels as 29 and was 89 % sure.
- **Keep a record.** Who changed what, when, and what the reader had said.

## Three ways to get it

**Buy it with the reader.** Several paid products for documents have a review screen inside. You get storage, accounts and support. The screen belongs to that product, so changing the reader later means changing the screen as well.

**Build it.** A page on the left and a form on the right is the quick part. These took us longer:

- Google gives a group and its parts a number each. In [one of its own sample files](https://github.com/googleapis/python-documentai-toolbox/blob/87d2fc160db3d9d5c3306f7e607f148462747aec/tests/unit/resources/0/toolbox_invoice_test-0.json) the tax says 100 % outside and 0.9 % inside. Take the inner one.
- Azure gives a field that it looked for and didn't find without a value. Our first version dropped those without a word, so nobody was asked.
- 03/04/2026 is two dates. The reader can be 99 % sure of the letters, and you still don't know the day.
- 09:90 was read with 89 %. The number says how clear the signs were. It doesn't know what a time is.

**Take ours and change it.** NexusHQ is a review screen for the output of Amazon Textract, Azure Document Intelligence, Google Document AI, Tesseract or plain JSON. It is free, the code is open, and it does the six things above. You can [open your own file](/viewer/) now: it stays in your browser.

It is new, and nobody but us has used it so far. It has no accounts, no storage and no list of waiting documents. Those are yours to add, or [ask us](https://fardanahmed.github.io/paper-forms-to-data/).

## If you are on one of the two today

Amazon says that existing customers can go on, so nothing has to happen this week. Before you move, take out what you already have: which fields people were asked for, and what they changed. With that list you can [work out your limit](/threshold/) from your own documents.
