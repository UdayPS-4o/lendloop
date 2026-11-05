/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as admin from "../admin.js";
import type * as alertActions from "../alertActions.js";
import type * as community from "../community.js";
import type * as crons from "../crons.js";
import type * as demo from "../demo.js";
import type * as http from "../http.js";
import type * as integrations from "../integrations.js";
import type * as lib_alerts from "../lib/alerts.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_availability from "../lib/availability.js";
import type * as lib_chaos from "../lib/chaos.js";
import type * as lib_community from "../lib/community.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_domain from "../lib/domain.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_events from "../lib/events.js";
import type * as lib_functions from "../lib/functions.js";
import type * as lib_listings from "../lib/listings.js";
import type * as lib_loanMachine from "../lib/loanMachine.js";
import type * as lib_membership from "../lib/membership.js";
import type * as lib_n8n from "../lib/n8n.js";
import type * as lib_people from "../lib/people.js";
import type * as lib_policy from "../lib/policy.js";
import type * as lib_rateLimit from "../lib/rateLimit.js";
import type * as lib_signing from "../lib/signing.js";
import type * as lib_validators from "../lib/validators.js";
import type * as loans from "../loans.js";
import type * as members from "../members.js";
import type * as messages from "../messages.js";
import type * as monitoring from "../monitoring.js";
import type * as ops from "../ops.js";
import type * as opsActions from "../opsActions.js";
import type * as outbox from "../outbox.js";
import type * as reports from "../reports.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  admin: typeof admin;
  alertActions: typeof alertActions;
  community: typeof community;
  crons: typeof crons;
  demo: typeof demo;
  http: typeof http;
  integrations: typeof integrations;
  "lib/alerts": typeof lib_alerts;
  "lib/audit": typeof lib_audit;
  "lib/availability": typeof lib_availability;
  "lib/chaos": typeof lib_chaos;
  "lib/community": typeof lib_community;
  "lib/dates": typeof lib_dates;
  "lib/domain": typeof lib_domain;
  "lib/errors": typeof lib_errors;
  "lib/events": typeof lib_events;
  "lib/functions": typeof lib_functions;
  "lib/listings": typeof lib_listings;
  "lib/loanMachine": typeof lib_loanMachine;
  "lib/membership": typeof lib_membership;
  "lib/n8n": typeof lib_n8n;
  "lib/people": typeof lib_people;
  "lib/policy": typeof lib_policy;
  "lib/rateLimit": typeof lib_rateLimit;
  "lib/signing": typeof lib_signing;
  "lib/validators": typeof lib_validators;
  loans: typeof loans;
  members: typeof members;
  messages: typeof messages;
  monitoring: typeof monitoring;
  ops: typeof ops;
  opsActions: typeof opsActions;
  outbox: typeof outbox;
  reports: typeof reports;
  tools: typeof tools;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
