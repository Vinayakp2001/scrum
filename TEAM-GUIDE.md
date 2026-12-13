# CWMS Team Guide

**Company Work Management System — A Guide for Everyone**

---

## Overview

CWMS stands for **Company Work Management System**. It is the company's central platform for work. Every task, daily report, issue, approval, and cross-department request goes through here. Instead of scattered WhatsApp messages, emails, and spreadsheets, everything is in one place — visible, trackable, and accountable.

It runs entirely inside Google. You open a link in your browser, sign in with your company Google account, and you're in. There is nothing to download and no separate password to remember.

---

## How to Access It

Open this link in any browser:

**https://script.google.com/macros/s/AKfycbz3HaeRj-QU7fybfha-139WRUe_hQ7rqcte9Xe3Juxd0TMfrP58S3Lg97fp3N0G1NEVAQ/exec**

Google will ask you to confirm your account — the same step you see when signing into Gmail. Once confirmed, the system recognises you and takes you straight to your dashboard. No extra steps.

If you have never signed in before, the system must have your Google email address added by an administrator first. See the **Getting Added** section below.

---

## Your Role

Everyone in the company has exactly one of three roles. Your role determines what you can see and do in the system.

### Employee

A regular team member. You can:
- View and work on tasks assigned to you
- Submit your daily report
- Raise issue tickets when something is blocking your work
- View the projects you are part of

### Department Head

You lead a department. Everything an Employee can do, plus:
- See your whole team's tasks and progress
- See who has and hasn't submitted their daily report
- Plan and review weekly sprints for your team
- Handle incoming Cross-Department Requests
- Review and approve tasks that need sign-off

### Management

Company leadership. Full visibility across everything, plus:
- View company-wide dashboards and performance breakdowns
- Manage employees (add, deactivate)
- Manage clients and create projects
- Receive weekly summary reports by email

---

## The Four Departments

| Code | Department |
|------|------------|
| DEPT-01 | Management |
| DEPT-02 | Development |
| DEPT-03 | Design |
| DEPT-04 | Operations |

---

## What Each Part of the System Does

### Sign In

Open the link, confirm your Google account, and you're in. The system looks up your email, confirms you're registered, and sends you to your dashboard. If your account hasn't been added yet, you'll see an "Access Denied" page — contact your administrator to be registered.

---

### Tasks

Tasks are the core of the system. Every piece of work is recorded as a task. Each task has:
- A **title** and **description** of the work
- A **deadline**
- A **priority**: Critical, High, Medium, or Low
- A **status** that moves through the following stages:

```
Not Started → In Progress → On Hold / Blocked → In Review → Completed
```

When you finish a task and it needs sign-off, change its status to **In Review** — this triggers an approval request. If a task is stuck and outside your control, mark it **Blocked** and raise a ticket.

---

### Daily Reports

Every working day, before **5:30 PM**, each employee submits a short daily report covering:
- What you planned for the day
- What you actually completed
- What is still remaining
- Any blockers you hit
- What you plan to do tomorrow

Department Heads can see at a glance who has and hasn't submitted each day. Management receives a compiled weekly summary every Friday evening by email.

**One report per person per day** — you cannot submit a second one for the same day.

---

### Issue Tickets

If something outside your control is blocking your work, you raise a ticket. Describe the problem clearly, and your Department Head will review it and resolve it.

One important rule: **you cannot resolve your own ticket**. Someone else must close it. This keeps the process honest and ensures issues are genuinely dealt with.

---

### Approvals

Some tasks need sign-off before they can be marked complete. Depending on the task's importance:
- **Department-level** tasks are approved by the Department Head.
- **Management-level** tasks are approved by someone in Management.

Every approval decision — approved or rejected, with any notes — is permanently recorded. You cannot approve your own task.

---

### Cross-Department Requests (CDRs)

When one department needs work from another, the requesting Department Head raises a **Cross-Department Request** — a formal written request describing what is needed and by when.

The receiving department's head then either:
- **Accepts** it — and a task is automatically created in their department's work queue, or
- **Rejects** it — with a written reason.

CDRs exist so that inter-department work is documented and tracked, rather than requested and forgotten over chat. The receiving department must respond within **24 hours**.

---

### Sprint Planning

Each week, Department Heads plan a **sprint**: a focused list of tasks the team commits to completing that week (Monday to Friday).

At the end of the week, the head reviews the sprint and notes what was achieved. Any tasks that weren't completed are automatically flagged as "carry forward" and roll into the next sprint.

This gives everyone a shared, honest view of what the team committed to and what was actually delivered. Only one sprint per department can run per week.

---

### Dashboards

Everyone sees a dashboard designed for their role.

**Employees** see:
- Their open tasks
- How many tasks are overdue
- Whether they've submitted today's report
- Their open tickets

**Department Heads** see:
- The full team's task breakdown
- Who is missing today's report
- Pending CDRs for their department
- Open tickets in their department

**Management** sees:
- Company-wide totals: tasks, overdue, completed this week
- Open tickets and pending approvals
- A department-by-department performance breakdown
- A list of urgent and blocked items needing attention

Dashboards refresh automatically every 30 minutes.

---

### Notifications

The system sends emails automatically — you don't need to trigger them manually. You'll get an email when:
- A task is assigned to you
- One of your tasks goes overdue
- A ticket is raised in your department (Department Heads)
- An approval decision is made on your task
- A CDR arrives for your department (Department Heads)
- You haven't submitted your daily report by 6 PM (a reminder is sent)

Management also receives a compiled weekly summary every Friday evening.

---

### Clients and Projects

Management can add clients to the system and create projects linked to those clients. Each project tracks its milestones, overall progress, and which departments are responsible. Individual tasks can be linked to a specific project, so work is always connected to the bigger picture.

---

### Project Financials (CRM)

Department Heads and Management can track the financial side of each project from the **Project Financials** page.

**Milestones** — optional progress checkpoints for a project. Each milestone carries a weight percentage (e.g. 25% of the project). As milestones are completed, the project's overall progress updates automatically. Department Heads create and complete milestones for their own projects.

**Expenses** — line items recording what has been spent on a project (travel, software, materials, etc.). Department Heads log expenses; Management can remove them. The page always shows the agreed contract price, total expenses, and the resulting net margin.

**Invoices** — Management raises invoices against a project and sends them to the client by email. Department Heads can also raise an invoice, but it goes into a "Pending Approval" state until Management approves it. Once approved, Management sends the invoice as a formatted HTML email directly to the client contact on file.

Management also has an **Invoices** page showing all invoices across every project, with status filters and the ability to approve, send, and mark invoices as paid.

---

## A Typical Day or Week

### If you are an Employee

**Morning:** Open your Dashboard, check your open tasks, and start working.

**During the day:** If a task gets stuck, raise a ticket so it's on record and your Department Head can help.

**End of day:** Submit your Daily Report before 5:30 PM.

**When a task is finished and needs sign-off:** Change its status to "In Review" — the system will route it for approval automatically.

---

### If you are a Department Head

**Monday:** Plan the week's sprint — select the tasks your team is committing to and lock them in.

**Every day:** Check your Department Dashboard. Look at missing reports, review any new tickets, and check for incoming CDRs.

**When a task needs approval:** Review it in the Approvals Queue and approve or reject it with a note.

**Friday:** Close out the sprint, write your review notes on what was delivered, and prepare for the next week.

**As needed:** Raise CDRs to other departments when collaborative work is required.

---

### If you are in Management

- Review the Management Dashboard for the company's overall health.
- Check urgent and blocked tasks and act on them.
- Add new employees when someone joins the company.
- Add clients and set up projects as the business requires.
- Read your weekly Friday summary email for a full picture of the week.

---

## Rules Everyone Should Know

| Rule | Detail |
|------|--------|
| One daily report per day | You cannot submit a second report on the same day. |
| One task update per day | You cannot update the same task twice in one day. |
| You cannot resolve your own ticket | Someone else must close it. |
| You cannot approve your own task | A different person must approve. |
| Sprints run Monday to Friday | One sprint per department per week. |
| CDRs must be responded to | The receiving department has 24 hours to accept or reject. |

---

## What the System Handles Automatically

You don't need to do anything for these — they happen on their own.

| When | What happens |
|------|--------------|
| Every hour | Pending email notifications are sent out |
| Every morning at 8 AM | Tasks past their deadline are marked overdue, and the assigned person is notified |
| Every evening at 6 PM | Anyone who hasn't submitted their daily report gets a reminder email |
| Every Friday at 6 PM | Management receives a company-wide weekly summary email |
| Every 30 minutes | Dashboard data refreshes |
| First of every month | Old task updates and reports are archived to keep the system running smoothly |

---

## Getting Added to the System

Before you can sign in for the first time, your Google email address needs to be registered by a CWMS administrator (someone with the Management role). Once they've added you, just open the link, sign in with your Google account, and the system will recognise you immediately — no further steps needed.

If you're a new joiner, ask your manager or HR to request your account from the administrator before your first day.

---

## If Something Goes Wrong

**"Access Denied" page**
Your Google account hasn't been added to the system yet. Contact your administrator and give them your company Google email address.

**"Account Inactive" page**
Your account has been deactivated. Contact your administrator to have it reactivated.

**Page not loading or showing an error**
Try refreshing the page. If the problem continues, take a screenshot and send it to your administrator so they can investigate.

**Not receiving email notifications**
Check your spam folder. If notifications consistently don't arrive, let your administrator know.

---

*For any questions not covered here, contact your CWMS administrator or department head.*
