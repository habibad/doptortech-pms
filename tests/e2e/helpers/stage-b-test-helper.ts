import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

export interface StageBE2EFixtureIds {
  clientId: string;
  contactId: string;
  queryId: string;
  proposalId: string;
  dealId: string;
  projectId?: string;
  projectCode?: string;
  milestoneId?: string;
  taskId?: string;
  taskCode?: string;
}

function getDbClient(): Client {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for Stage B E2E test helpers.");
  }
  return new Client({ connectionString });
}

export async function getEmployeeIdByUserId(userId: string): Promise<string> {
  const client = getDbClient();
  await client.connect();
  try {
    const res = await client.query<{ id: string }>(
      "SELECT id FROM employees WHERE user_id = $1::uuid LIMIT 1",
      [userId],
    );
    if (!res.rows[0]) {
      throw new Error(`Employee profile not found for user ${userId}`);
    }
    return res.rows[0].id;
  } finally {
    await client.end();
  }
}

export async function seedE2EConfirmedDeal(params: {
  companyPrefix: string;
  ownerUserId: string;
}): Promise<StageBE2EFixtureIds> {
  const client = getDbClient();
  await client.connect();
  try {
    const ownerEmpRes = await client.query<{ id: string }>(
      "SELECT id FROM employees WHERE user_id = $1::uuid LIMIT 1",
      [params.ownerUserId],
    );
    const ownerEmpId = ownerEmpRes.rows[0]?.id;
    if (!ownerEmpId) throw new Error("Owner employee record missing.");

    const leadSourceRes = await client.query<{ id: string }>(
      "SELECT id FROM lead_sources WHERE is_active = true LIMIT 1",
    );
    const serviceRes = await client.query<{ id: string }>(
      "SELECT id FROM services WHERE is_active = true LIMIT 1",
    );
    if (!leadSourceRes.rows[0] || !serviceRes.rows[0]) {
      throw new Error("Seeded lead_sources and services are required.");
    }

    const suffix = randomUUID().slice(0, 6).toUpperCase();
    const clientId = randomUUID();
    const contactId = randomUUID();
    const queryId = randomUUID();
    const proposalId = randomUUID();
    const dealId = randomUUID();

    await client.query(
      `INSERT INTO clients (id, company_name, country, client_type, status, created_at, updated_at)
       VALUES ($1::uuid, $2, 'United States', 'ENTERPRISE', 'ACTIVE', NOW(), NOW())`,
      [clientId, `${params.companyPrefix} ${suffix}`],
    );

    await client.query(
      `INSERT INTO client_contacts (id, client_id, name, email, designation, is_primary, created_at, updated_at)
       VALUES ($1::uuid, $2::uuid, 'Alex Rivera', $3, 'Director of Product', true, NOW(), NOW())`,
      [contactId, clientId, `alex-${suffix.toLowerCase()}@e2e.doptortech.local`],
    );

    await client.query(
      `INSERT INTO client_queries (id, query_code, client_id, client_contact_id, lead_source_id, subject, requirements, estimated_budget, currency, status, received_at, qualified_at, created_at, updated_at)
       VALUES ($1::uuid, $2, $3::uuid, $4::uuid, $5::uuid, $6, 'Full web portal + analytics scope.', 18500, 'USD', 'WON', NOW(), NOW(), NOW(), NOW())`,
      [
        queryId,
        `QRY-E2E-${suffix}`,
        clientId,
        contactId,
        leadSourceRes.rows[0].id,
        `${params.companyPrefix} Portal ${suffix}`,
      ],
    );

    await client.query(
      `INSERT INTO proposals (id, proposal_code, query_id, created_by, version_number, scope_summary, total_amount, currency, status, sent_at, accepted_at, created_at, updated_at)
       VALUES ($1::uuid, $2, $3::uuid, $4::uuid, 1, 'Core application + QA', 18500, 'USD', 'ACCEPTED', NOW(), NOW(), NOW(), NOW())`,
      [proposalId, `PRP-E2E-${suffix}`, queryId, ownerEmpId],
    );

    await client.query(
      `INSERT INTO deals (id, deal_code, query_id, accepted_proposal_id, confirmed_budget, currency, status, confirmed_at, created_at, updated_at)
       VALUES ($1::uuid, $2, $3::uuid, $4::uuid, 18500, 'USD', 'CONFIRMED', NOW(), NOW(), NOW())`,
      [dealId, `DL-E2E-${suffix}`, queryId, proposalId],
    );

    await client.query(
      `INSERT INTO deal_services (id, deal_id, service_id, agreed_scope, agreed_amount)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'Full Stack Platform Delivery', 18500)`,
      [randomUUID(), dealId, serviceRes.rows[0].id],
    );

    return { clientId, contactId, queryId, proposalId, dealId };
  } finally {
    await client.end();
  }
}

export async function seedE2EProjectFixture(params: {
  companyPrefix: string;
  assignerUserId: string;
  pmUserId: string;
  smUserId: string;
  devUserId: string;
  salesMemberUserId?: string;
}): Promise<StageBE2EFixtureIds> {
  const base = await seedE2EConfirmedDeal({
    companyPrefix: params.companyPrefix,
    ownerUserId: params.smUserId,
  });
  const client = getDbClient();
  await client.connect();
  try {
    const getEmp = async (uid: string) => {
      const r = await client.query<{ id: string }>(
        "SELECT id FROM employees WHERE user_id = $1::uuid LIMIT 1",
        [uid],
      );
      return r.rows[0]!.id;
    };

    const assignerEmp = await getEmp(params.assignerUserId);
    const pmEmp = await getEmp(params.pmUserId);
    const smEmp = await getEmp(params.smUserId);
    const devEmp = await getEmp(params.devUserId);
    const salesEmp = params.salesMemberUserId ? await getEmp(params.salesMemberUserId) : smEmp;

    const serviceRes = await client.query<{ id: string }>(
      "SELECT id FROM services WHERE is_active = true LIMIT 1",
    );
    const todoStatusRes = await client.query<{ id: string }>(
      "SELECT id FROM task_statuses WHERE code = 'TODO' LIMIT 1",
    );

    const suffix = randomUUID().slice(0, 6).toUpperCase();
    const projectId = randomUUID();
    const projectCode = `PRJ-E2E-${suffix}`;
    const briefId = randomUUID();
    const milestoneId = randomUUID();
    const taskId = randomUUID();
    const taskCode = `TSK-E2E-${suffix}`;

    await client.query(
      `INSERT INTO projects (id, project_code, client_id, deal_id, launched_by, title, description, priority, status, budget, currency, progress_percent, launch_date, deadline, created_at, updated_at)
       VALUES ($1::uuid, $2, $3::uuid, $4::uuid, $5::uuid, $6, 'Automated Stage B E2E execution fixture project.', 'HIGH', 'IN_PROGRESS', 18500, 'USD', 0, CURRENT_DATE, CURRENT_DATE + 30, NOW(), NOW())`,
      [projectId, projectCode, base.clientId, base.dealId, assignerEmp, `${params.companyPrefix} Project ${suffix}`],
    );

    await client.query(
      `INSERT INTO project_services (id, project_id, service_id, scope_summary)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'Core SaaS Delivery')`,
      [randomUUID(), projectId, serviceRes.rows[0]!.id],
    );

    const assignRoles: Array<[string, string, string]> = [
      ["PROJECT_MANAGER", pmEmp, assignerEmp],
      ["SALES_MANAGER", smEmp, assignerEmp],
      ["PRIMARY_DEVELOPER", devEmp, pmEmp],
      ["SALES_MEMBER", salesEmp, smEmp],
    ];
    for (const [role, empId, byId] of assignRoles) {
      await client.query(
        `INSERT INTO project_assignments (id, project_id, employee_id, assignment_role, assigned_by, assigned_at)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::"ProjectAssignmentRole", $5::uuid, NOW())`,
        [randomUUID(), projectId, empId, role, byId],
      );
    }

    await client.query(
      `INSERT INTO project_sales_briefs (id, project_id, version_number, created_by, client_requirements, agreed_scope, agreed_budget, client_commitments, created_at)
       VALUES ($1::uuid, $2::uuid, 1, $3::uuid, 'End-to-end SaaS dashboard with PostgreSQL.', 'Modules + QA staging', 'USD 18,500', 'Weekly stakeholder review.', NOW())`,
      [briefId, projectId, salesEmp],
    );

    await client.query(
      `UPDATE projects
       SET verified_sales_brief_id = $1::uuid, verified_brief_version = 1, sales_brief_verified_by = $2::uuid, sales_brief_verified_at = NOW()
       WHERE id = $3::uuid`,
      [briefId, smEmp, projectId],
    );

    await client.query(
      `INSERT INTO milestones (id, project_id, title, description, start_date, deadline, status, display_order, created_at, updated_at)
       VALUES ($1::uuid, $2::uuid, 'Phase 1 Core Build', 'Initial architecture & API integration', CURRENT_DATE, CURRENT_DATE + 14, 'IN_PROGRESS', 1, NOW(), NOW())`,
      [milestoneId, projectId],
    );

    await client.query(
      `INSERT INTO tasks (id, task_code, project_id, milestone_id, status_id, title, description, acceptance_criteria, priority, weight, progress_percent, deadline, created_at, updated_at)
       VALUES ($1::uuid, $2, $3::uuid, $4::uuid, $5::uuid, 'Implement Core Module', 'Build backend services and UI.', '["Zero TypeScript errors","All tests green"]'::jsonb, 'HIGH', 5, 0, CURRENT_DATE + 7, NOW(), NOW())`,
      [taskId, taskCode, projectId, milestoneId, todoStatusRes.rows[0]!.id],
    );

    await client.query(
      `INSERT INTO task_assignments (id, task_id, employee_id, assigned_by, contribution_share, assigned_at)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 100, NOW())`,
      [randomUUID(), taskId, devEmp, pmEmp],
    );

    return {
      ...base,
      projectId,
      projectCode,
      milestoneId,
      taskId,
      taskCode,
    };
  } finally {
    await client.end();
  }
}

export async function seedE2ESubmittedHandover(params: {
  projectId: string;
  outgoingUserId: string;
  incomingUserId: string;
}): Promise<{ handoverId: string; handoverCode: string }> {
  const client = getDbClient();
  await client.connect();
  try {
    const outEmp = (
      await client.query<{ id: string }>(
        "SELECT id FROM employees WHERE user_id = $1::uuid LIMIT 1",
        [params.outgoingUserId],
      )
    ).rows[0]?.id;
    const inEmp = (
      await client.query<{ id: string }>(
        "SELECT id FROM employees WHERE user_id = $1::uuid LIMIT 1",
        [params.incomingUserId],
      )
    ).rows[0]?.id;
    if (!outEmp || !inEmp) {
      throw new Error("Outgoing or incoming employee missing for seeded E2E handover.");
    }

    const handoverId = randomUUID();
    const handoverCode = `HND-E2E-${handoverId.slice(0, 6).toUpperCase()}`;
    await client.query(
      `INSERT INTO sales_handover_notes (
        id, handover_code, project_id, outgoing_employee_id, incoming_employee_id,
        status, handover_title, last_communication, conversation_status,
        latest_requirements, pending_actions, unresolved_issues, important_notes,
        next_followup_at, handover_at, submitted_at, updated_at
      ) VALUES (
        $1::uuid, $2, $3::uuid, $4::uuid, $5::uuid,
        'SUBMITTED', 'QA Shift Transition',
        'Sent updated staging timeline and security checklist to client contact.',
        'Awaiting client UAT confirmation call.',
        'Keep single sign-on toggle disabled during UAT.',
        'Confirm UAT feedback before Friday 3 PM.',
        'None blocking development.',
        'Escalate billing addendum question if client asks.',
        NOW() + INTERVAL '2 days', NOW(), NOW(), NOW()
      )`,
      [handoverId, handoverCode, params.projectId, outEmp, inEmp],
    );

    return { handoverId, handoverCode };
  } finally {
    await client.end();
  }
}

export async function seedE2EPendingCancellation(params: {
  projectId: string;
  requestedByUserId: string;
  firstEmployeeUserId: string;
  secondEmployeeUserId: string;
  approvedRefundAmount?: number;
}): Promise<{ cancellationId: string; cancellationCode: string }> {
  const client = getDbClient();
  await client.connect();
  try {
    const reqEmpRes = await client.query<{ id: string }>(
      "SELECT id FROM employees WHERE user_id = $1::uuid LIMIT 1",
      [params.requestedByUserId],
    );
    const emp1Res = await client.query<{ id: string }>(
      "SELECT id FROM employees WHERE user_id = $1::uuid LIMIT 1",
      [params.firstEmployeeUserId],
    );
    const emp2Res = await client.query<{ id: string }>(
      "SELECT id FROM employees WHERE user_id = $1::uuid LIMIT 1",
      [params.secondEmployeeUserId],
    );
    const reasonRes = await client.query<{ id: string }>(
      "SELECT id FROM cancellation_reasons WHERE is_active = true LIMIT 1",
    );
    const projRes = await client.query<{ budget: string | null }>(
      "SELECT budget FROM projects WHERE id = $1::uuid LIMIT 1",
      [params.projectId],
    );
    const reqEmpId = reqEmpRes.rows[0]?.id;
    const emp1Id = emp1Res.rows[0]?.id;
    const emp2Id = emp2Res.rows[0]?.id;
    const reasonId = reasonRes.rows[0]?.id;
    if (!reqEmpId || !emp1Id || !emp2Id || !reasonId) {
      throw new Error("Missing employee or cancellation_reason for E2E cancellation fixture.");
    }

    const cancellationId = randomUUID();
    const cancellationCode = `CAN-E2E-${cancellationId.slice(0, 6).toUpperCase()}`;
    const origValue = Number(projRes.rows[0]?.budget ?? 18500);
    const refundCap = params.approvedRefundAmount ?? 500;

    await client.query(
      `INSERT INTO project_cancellations (
        id, cancellation_code, project_id, reason_id, requested_by,
        cancellation_details, original_project_value, approved_refund_amount,
        currency, status, requested_at, created_at, updated_at
      ) VALUES (
        $1::uuid, $2, $3::uuid, $4::uuid, $5::uuid,
        'QA validation cancellation fixture with 50/50 split.', $6, $7,
        'USD', 'PENDING_ADMIN_APPROVAL', NOW(), NOW(), NOW()
      )`,
      [cancellationId, cancellationCode, params.projectId, reasonId, reqEmpId, origValue, refundCap],
    );

    await client.query(
      `INSERT INTO responsibility_allocations (
        id, cancellation_id, employee_id, responsibility_share, justification, status, created_at, updated_at
      ) VALUES
        ($1::uuid, $2::uuid, $3::uuid, 50.00, 'Primary engineering milestone slippage.', 'PENDING_REVIEW', NOW(), NOW()),
        ($4::uuid, $2::uuid, $5::uuid, 50.00, 'Sales client expectation mismatch.', 'PENDING_REVIEW', NOW(), NOW())`,
      [randomUUID(), cancellationId, emp1Id, randomUUID(), emp2Id],
    );

    return { cancellationId, cancellationCode };
  } finally {
    await client.end();
  }
}

export async function seedE2EReportingPeriod(periodName: string): Promise<string> {
  const client = getDbClient();
  await client.connect();
  try {
    const id = randomUUID();
    await client.query(
      `INSERT INTO reporting_periods (id, period_name, start_date, end_date, period_type, status, created_at)
       VALUES ($1::uuid, $2, '2026-01-01', '2027-12-31', 'MONTHLY', 'OPEN', NOW())`,
      [id, periodName],
    );
    return id;
  } finally {
    await client.end();
  }
}

export async function cleanupE2EKpiArtifacts(opts: {
  employeeUserIds: string[];
  periodNamePrefix?: string;
}): Promise<void> {
  const client = getDbClient();
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = 'replica'");

    const empRows = opts.employeeUserIds.length
      ? await client.query<{ id: string }>(
          "SELECT id FROM employees WHERE user_id = ANY($1::uuid[])",
          [opts.employeeUserIds],
        )
      : { rows: [] };
    const empIds = empRows.rows.map((r) => r.id);

    const periodRows = opts.periodNamePrefix
      ? await client.query<{ id: string }>(
          "SELECT id FROM reporting_periods WHERE period_name LIKE $1",
          [`${opts.periodNamePrefix}%`],
        )
      : { rows: [] };
    const periodIds = periodRows.rows.map((r) => r.id);

    if (empIds.length > 0 || periodIds.length > 0) {
      const kpiRows = await client.query<{ id: string }>(
        `SELECT id FROM employee_kpi_results
         WHERE ($1::int > 0 AND employee_id = ANY($2::uuid[]))
            OR ($3::int > 0 AND period_id = ANY($4::uuid[]))`,
        [empIds.length, empIds, periodIds.length, periodIds],
      );
      const kpiIds = kpiRows.rows.map((r) => r.id);
      if (kpiIds.length > 0) {
        await client.query("DELETE FROM employee_kpi_metric_results WHERE kpi_result_id = ANY($1::uuid[])", [kpiIds]);
        await client.query("DELETE FROM employee_kpi_results WHERE id = ANY($1::uuid[])", [kpiIds]);
      }
    }
    if (periodIds.length > 0) {
      await client.query("DELETE FROM reporting_periods WHERE id = ANY($1::uuid[])", [periodIds]);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

export async function cleanupE2EFixtureByClientPrefix(companyPrefix: string): Promise<void> {
  const client = getDbClient();
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = 'replica'");
    const cRows = await client.query<{ id: string }>(
      "SELECT id FROM clients WHERE company_name LIKE $1",
      [`${companyPrefix}%`],
    );
    const clientIds = cRows.rows.map((r) => r.id);
    if (clientIds.length === 0) return;

    const qRows = await client.query<{ id: string }>(
      "SELECT id FROM client_queries WHERE client_id = ANY($1::uuid[])",
      [clientIds],
    );
    const queryIds = qRows.rows.map((r) => r.id);

    const dRows = queryIds.length
      ? await client.query<{ id: string }>(
          "SELECT id FROM deals WHERE query_id = ANY($1::uuid[])",
          [queryIds],
        )
      : { rows: [] };
    const dealIds = dRows.rows.map((r) => r.id);

    const pRows = await client.query<{ id: string }>(
      "SELECT id FROM projects WHERE client_id = ANY($1::uuid[])",
      [clientIds],
    );
    const projectIds = pRows.rows.map((r) => r.id);

    if (projectIds.length > 0) {
      await client.query(
        "UPDATE projects SET verified_sales_brief_id = NULL WHERE id = ANY($1::uuid[])",
        [projectIds],
      );
      const handoverRows = await client.query<{ id: string }>(
        "SELECT id FROM sales_handover_notes WHERE project_id = ANY($1::uuid[])",
        [projectIds],
      );
      const handoverIds = handoverRows.rows.map((r) => r.id);
      if (handoverIds.length > 0) {
        await client.query(
          "DELETE FROM audit_logs WHERE entity_id = ANY($1::uuid[])",
          [handoverIds],
        );
        await client.query(
          "UPDATE sales_handover_notes SET supersedes_handover_id = NULL WHERE id = ANY($1::uuid[])",
          [handoverIds],
        );
        await client.query(
          "DELETE FROM sales_handover_notes WHERE id = ANY($1::uuid[])",
          [handoverIds],
        );
      }
      await client.query(
        "DELETE FROM client_interactions WHERE project_id = ANY($1::uuid[])",
        [projectIds],
      );
      await client.query(
        "DELETE FROM deliverable_reviews WHERE deliverable_id IN (SELECT id FROM deliverables WHERE project_id = ANY($1::uuid[]))",
        [projectIds],
      );
      await client.query("DELETE FROM deliverables WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query(
        "DELETE FROM task_comments WHERE task_id IN (SELECT id FROM tasks WHERE project_id = ANY($1::uuid[]))",
        [projectIds],
      );
      await client.query(
        "DELETE FROM task_status_history WHERE task_id IN (SELECT id FROM tasks WHERE project_id = ANY($1::uuid[]))",
        [projectIds],
      );
      await client.query(
        "DELETE FROM task_assignments WHERE task_id IN (SELECT id FROM tasks WHERE project_id = ANY($1::uuid[]))",
        [projectIds],
      );
      await client.query(
        "DELETE FROM project_update_comments WHERE update_id IN (SELECT id FROM project_updates WHERE project_id = ANY($1::uuid[]))",
        [projectIds],
      );
      await client.query("DELETE FROM project_updates WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query("DELETE FROM tasks WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query("DELETE FROM milestones WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query(
        "DELETE FROM project_scope_items WHERE scope_version_id IN (SELECT id FROM project_scope_versions WHERE project_id = ANY($1::uuid[]))",
        [projectIds],
      );
      await client.query("DELETE FROM project_scope_versions WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query(
        "DELETE FROM scope_change_items WHERE change_request_id IN (SELECT id FROM scope_change_requests WHERE project_id = ANY($1::uuid[]))",
        [projectIds],
      );
      await client.query("DELETE FROM scope_change_requests WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query("DELETE FROM project_activities WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query("DELETE FROM project_status_history WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query(
        "DELETE FROM project_high_priority_acknowledgements WHERE escalation_id IN (SELECT id FROM project_high_priority_cases WHERE project_id = ANY($1::uuid[]))",
        [projectIds],
      );
      await client.query("DELETE FROM project_high_priority_cases WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query("DELETE FROM project_priority_history WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query("DELETE FROM project_deadline_history WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query("DELETE FROM project_assignments WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query("DELETE FROM project_services WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query("DELETE FROM project_sales_briefs WHERE project_id = ANY($1::uuid[])", [projectIds]);
      const canRows = await client.query<{ id: string }>(
        "SELECT id FROM project_cancellations WHERE project_id = ANY($1::uuid[])",
        [projectIds],
      );
      const canIds = canRows.rows.map((r) => r.id);
      if (canIds.length > 0) {
        const refRows = await client.query<{ id: string }>(
          "SELECT id FROM refunds WHERE cancellation_id = ANY($1::uuid[])",
          [canIds],
        );
        const refIds = refRows.rows.map((r) => r.id);
        if (refIds.length > 0) {
          await client.query("DELETE FROM refund_transaction_events WHERE refund_id = ANY($1::uuid[])", [refIds]);
          await client.query("DELETE FROM refunds WHERE id = ANY($1::uuid[])", [refIds]);
        }
        await client.query("DELETE FROM responsibility_allocation_history WHERE cancellation_id = ANY($1::uuid[])", [canIds]);
        await client.query("DELETE FROM responsibility_allocations WHERE cancellation_id = ANY($1::uuid[])", [canIds]);
        await client.query("DELETE FROM project_cancellations WHERE id = ANY($1::uuid[])", [canIds]);
      }
      await client.query(
        "DELETE FROM notification_deliveries WHERE notification_id IN (SELECT id FROM notifications WHERE project_id = ANY($1::uuid[]))",
        [projectIds],
      );
      await client.query("DELETE FROM notifications WHERE project_id = ANY($1::uuid[])", [projectIds]);
      await client.query("DELETE FROM projects WHERE id = ANY($1::uuid[])", [projectIds]);
    }

    const allEntityIds = [...clientIds, ...queryIds, ...dealIds, ...projectIds];
    if (allEntityIds.length > 0) {
      await client.query("DELETE FROM audit_logs WHERE entity_id = ANY($1::uuid[])", [allEntityIds]);
    }

    if (dealIds.length > 0) {
      await client.query("DELETE FROM deal_services WHERE deal_id = ANY($1::uuid[])", [dealIds]);
      await client.query("DELETE FROM deals WHERE id = ANY($1::uuid[])", [dealIds]);
    }
    if (queryIds.length > 0) {
      await client.query("DELETE FROM query_activities WHERE query_id = ANY($1::uuid[])", [queryIds]);
      await client.query("DELETE FROM client_interactions WHERE query_id = ANY($1::uuid[])", [queryIds]);
      await client.query("DELETE FROM proposals WHERE query_id = ANY($1::uuid[])", [queryIds]);
      await client.query("DELETE FROM client_queries WHERE id = ANY($1::uuid[])", [queryIds]);
    }
    await client.query("DELETE FROM client_interactions WHERE client_id = ANY($1::uuid[])", [clientIds]);
    await client.query("DELETE FROM client_contacts WHERE client_id = ANY($1::uuid[])", [clientIds]);
    await client.query("DELETE FROM clients WHERE id = ANY($1::uuid[])", [clientIds]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}
