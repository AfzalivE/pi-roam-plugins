// Tests only: a project on a real server, its coordinator and its threads each on a scripted model.
import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type JsonValue,
	type PiRoamPrincipal,
	Request,
	type RequestId,
	RequestInbox,
	type SessionId,
	sessionOf,
	sleep,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ROOT_MAIN, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, type PagePerson, type TestServer, testModelProvider, within } from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView, EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { type HubId, HubKind, Note, Project, type ProjectSettings, type ThreadRow } from "../contract.ts";

export type Lab = {
	readonly project: WorkspaceId;
	/** The project's page's address. */
	readonly address: string;
	readonly hub: HubId;
	readonly repo: string;
	readonly coordinator: SessionId;
	settings(): Promise<ProjectSettings>;
	threads(until: (rows: readonly ThreadRow[]) => boolean): Promise<readonly ThreadRow[]>;
	/** Runs `act` on the hub as the owner. */
	act<T>(act: (hub: OwnersHub, ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T>;
	say(session: SessionId, text: string): Promise<void>;
	/** A session's entries once `done` holds of them. */
	entries(session: SessionId, done: (entries: readonly EntryRecord[]) => boolean): Promise<readonly EntryRecord[]>;
	/** The coordinator's notes (from the plugin, another project), as JSON, once there are `count`. */
	notes(count?: number): Promise<readonly string[]>;
	/** A session made in `place`, on the threads' model. */
	session(place: WorkspaceId, name: string): Promise<SessionId>;
	/** The request open for the owner, once there is one; and its answer. */
	request(): Promise<RequestId>;
	answer(request: RequestId, value: JsonValue): Promise<void>;
	readonly pi: WorkspaceId;
	close(): Promise<void>;
};
export type OwnersHub = NonNullable<ReturnType<typeof edits>>;
const edits = (ref: Awaited<ReturnType<typeof hubRef>>) => withTicks(ref, "edit");
const hubRef = (ctx: Ctx<PiRoamPrincipal>, project: WorkspaceId, hub: HubId) =>
	ctx.get(HubKind.contract, { workspace: project, thing: hub });

export async function gitRepo(): Promise<string> {
	const repo = await realpath(await mkdtemp(join(tmpdir(), "projects-repo-")));
	const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { stdio: "pipe" });
	git("init", "-q", "-b", "main");
	git("config", "user.email", "test@example.com");
	git("config", "user.name", "Test");
	await writeFile(join(repo, "README.md"), "# Repo\n");
	git("add", ".");
	git("commit", "-qm", "First");
	return repo;
}

export async function lab(
	server: TestServer,
	owner: PagePerson,
	scripts: { readonly coordinator: readonly string[]; readonly thread: readonly string[] },
	options: { readonly name?: string; readonly repo?: boolean; readonly goal?: string } = {},
): Promise<Lab> {
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(fn, context);
	const as = async <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		(await server.client(owner, context)).root(fn, context);
	const repo = options.repo === false ? "" : await gitRepo();
	const pi = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	const modelOf = async (name: string, script: readonly string[]) => ({
		provider: await testModelProvider(server, { workspace: pi, by: owner, script, name }, context),
		model: ids.model("faux-1"),
		thinking: "off" as const,
	});
	const coordinatorModel = await modelOf("Coordinator model", scripts.coordinator);
	const threadModel = await modelOf("Thread model", scripts.thread);
	const { workspace: project } = await asServer(async (ctx) =>
		makeWorkspace(
			await ctx.get(Things, {}),
			Project,
			{
				workspace: pi,
				name: options.name ?? "API performance",
				input: {
					goal: options.goal ?? "Keep it fast",
					model: coordinatorModel,
					folders: repo === "" ? [] : [repo],
				},
				by: { kind: "person", person: owner.person },
			},
			ctx,
		),
	);
	const hub = await as(async (ctx) => {
		const list = await ctx.get(ThingsList, { workspace: project, kind: HubKind.name, from: "" });
		const { rows } = await until(list.list, (now) => now.rows.length > 0, within("the hub", ctx));
		return idOf(HubKind, rows[0]!)!;
	});
	const read = async <T>(fn: (ref: NonNullable<ReturnType<typeof readOf>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		as(async (ctx) => fn(readOf(await hubRef(ctx, project, hub))!, ctx));
	const act: Lab["act"] = (fn) => as(async (ctx) => fn(edits(await hubRef(ctx, project, hub))!, ctx));
	await act((edit, ctx) => edit.set({ threadModel }, ctx));
	const made = await read((ref, ctx) =>
		until(ref.settings, (now) => now.coordinator !== "", within("the coordinator", ctx)),
	);
	const entries: Lab["entries"] = (session, done) =>
		as(async (ctx) => {
			const feed = withTicks(await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN }), "read")!;
			const view = await until(
				feed.view,
				(now) => done((now as ConversationView | null)?.entries ?? []),
				within("the entries", ctx),
			);
			return (view as ConversationView).entries;
		});
	const notesOf = (shown: readonly EntryRecord[]) =>
		shown.filter(({ kind }) => kind === Note.kind).map(({ data }) => JSON.stringify(data));
	return {
		pi,
		notes: async (count = 0) =>
			notesOf(await entries(made.coordinator as SessionId, (shown) => notesOf(shown).length >= count)),
		session: async (place, name) =>
			sessionOf(
				(
					await asServer(async (ctx) =>
						makeWorkspace(
							await ctx.get(Things, {}),
							SessionWorkspace,
							{
								workspace: place,
								name,
								input: { model: threadModel },
								by: { kind: "person", person: owner.person },
							},
							ctx,
						),
					)
				).workspace,
			),
		request: () =>
			as(async (ctx) => {
				const inbox = await ctx.get(RequestInbox, {});
				for (;;) {
					const { rows } = await inbox.actionablePage({ limit: 10 }, ctx);
					if (rows[0] !== undefined) return rows[0].request;
					await sleep(50, within("a request", ctx));
				}
			}),
		answer: (request, value) =>
			as(async (ctx) => {
				await (await ctx.get(Request, { request })).answer!({ answer: value }, ctx);
			}),
		project,
		address: `/w/${pi}/${project}`,
		hub,
		repo,
		coordinator: made.coordinator as SessionId,
		settings: () => read((ref, ctx) => until(ref.settings, () => true, ctx)),
		threads: (done) => read((ref, ctx) => until(ref.threads, done, within("the threads", ctx))),
		act,
		say: (session, text) =>
			as(async (ctx) => {
				const feed = await ctx.get(AgentConversation, { session, conversation: ROOT_MAIN });
				await withTicks(feed, "send")!.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx);
			}),
		entries,
		close: async () => {
			const { home } = await read((ref, ctx) => until(ref.settings, () => true, ctx));
			// Only what this test's project made there.
			if (home.startsWith(`${homedir()}/.pi-projects/`) || home.includes("/.pi-projects/"))
				await rm(home, { recursive: true, force: true });
			if (repo !== "") await rm(repo, { recursive: true, force: true });
		},
	};
}
const readOf = (ref: Awaited<ReturnType<typeof hubRef>>) => withTicks(ref, "read");
