# CWMS — Sheet Headers Reference

Add these headers to row 1 of each sheet tab. Copy them exactly — the code uses these names to look up columns.

---

## Departments
```
dept_id | dept_name | dept_abbreviation | dept_head_emp_id | description | created_at
```
Row 1, columns A–F.

---

## Employees
```
emp_id | full_name | google_email | google_sub | dept_id | designation | dept_head_emp_id | role_code | employment_status | date_joined | notes | created_at | updated_at
```
Row 1, columns A–M.

---

## Clients
```
cli_id | client_name | contact_person | contact_email | contact_phone | business_description | services_provided | assigned_dept_ids | onboarding_date | client_status | internal_notes | drive_folder_id | created_at | updated_at
```
Row 1, columns A–N.

---

## Projects
```
prj_id | cli_id | project_name | description | start_date | expected_completion | responsible_dept_ids | project_status | milestones | progress_pct | remaining_deliverables | drive_folder_id | notes | created_by_emp_id | created_at | updated_at
```
Row 1, columns A–P.

---

## ProjectDepartments
```
prj_id | dept_id | role_in_project | created_at
```
Row 1, columns A–D.

---

## Tasks
```
tsk_id | title | description | task_type | cli_id | prj_id | created_by_emp_id | assigned_emp_id | responsible_dept_id | mgmt_oversight_emp_id | priority | start_date | deadline | status | progress_pct | approval_tier | approval_status | current_approver_emp_id | is_cross_dept | parent_cdr_id | dependencies | pending_reason | pending_reason_detail | created_at | updated_at
```
Row 1, columns A–Y.

---

## TaskUpdates
```
upd_id | tsk_id | update_date | updated_by_emp_id | work_completed_today | progress_update | remaining_work | status_at_update | pending_reason | next_action | created_at
```
Row 1, columns A–K.

---

## DailyReports
```
rpt_id | emp_id | report_date | planned_today | completed_today | remaining | major_achievements | blockers | tomorrows_plan | submitted_at
```
Row 1, columns A–J.

---

## IssueTickets
```
tkt_id | tsk_id | cli_id | raised_by_emp_id | dept_id | issue_category | description | assigned_resolver_emp_id | mgmt_owner_emp_id | priority | ticket_status | mgmt_remarks | action_taken | resolution | rejection_reason | resolution_date | created_at | updated_at
```
Row 1, columns A–R.

---

## Approvals
```
apr_id | tsk_id | requested_by_emp_id | approver_emp_id | approval_tier | request_date | status | decision_date | comments
```
Row 1, columns A–I.

---

## ApprovalHistory
```
aph_id | apr_id | action_by_emp_id | action | comments | timestamp
```
Row 1, columns A–F.

---

## CrossDeptRequests
```
cdr_id | initiating_dept_id | receiving_dept_id | initiated_by_emp_id | related_tsk_id | description | deadline | priority | status | child_tsk_id | assigned_emp_id | accepted_by_emp_id | rejection_reason | created_at | updated_at
```
Row 1, columns A–O.

---

## WeeklySprints
```
spr_id | dept_id | week_start_date | week_end_date | targets | status | review_notes | created_by_emp_id | created_at
```
Row 1, columns A–I.

---

## SprintTasks
```
spr_id | tsk_id | committed_by_emp_id | carry_forward | created_at
```
Row 1, columns A–E.

---

## NotificationsQueue
```
ntf_id | recipient_emp_id | notification_type | subject | body | related_id | priority | status | created_at | sent_at | failure_reason
```
Row 1, columns A–K.

---

## Config
```
config_key | config_value | description | updated_at
```
Row 1, columns A–D.

---

## Cache
```
cache_key | cache_value | computed_at | valid_until
```
Row 1, columns A–D.

---

## ProjectMilestones
```
mst_id | prj_id | dept_id | title | description | weight_pct | status | completed_by_emp_id | completed_at | created_by_emp_id | created_at | updated_at
```
Row 1, columns A–L.

---

## ProjectFinancials
```
fin_id | prj_id | agreed_price | currency | expenses | notes | created_by_emp_id | created_at | updated_at
```
Row 1, columns A–I.
`expenses` stores a JSON array of line items: `[{category, description, amount, date, added_by_emp_id}]`

---

## Invoices
```
inv_id | prj_id | cli_id | raised_by_emp_id | approved_by_emp_id | invoice_date | due_date | amount | description | milestones_included | status | sent_at | payment_received_at | notes | created_at | updated_at
```
Row 1, columns A–P.
`milestones_included` stores a JSON array of `mst_id` values covered by this invoice.
