const GITHUB_GRAPHQL_URL = 'https://api.github.com/graphql'

const viewerPullRequestsQuery = `
  query ViewerPullRequests {
    viewer {
      id
      pullRequests(first: 30, orderBy: { field: CREATED_AT, direction: DESC }) {
        pageInfo { hasNextPage endCursor }
        nodes {
          githubId: id
          repository { nameWithOwner owner { id } }
          number
          title
          url
          state
          description: body
          additions
          deletions
          changedFiles
          createdAt
          updatedAt
          closedAt
          mergedAt
          reviews(first: 20) {
            pageInfo { hasNextPage endCursor }
            nodes {
              id
              author { login }
              body
              state
              submittedAt
              comments(first: 20) {
                pageInfo { hasNextPage endCursor }
                nodes {
                  id
                  author { login }
                  body
                  createdAt
                  url
                  path
                  line
                }
              }
            }
          }
          comments(first: 20) {
            pageInfo { hasNextPage endCursor }
            nodes {
              id
              author { login }
              body
              createdAt
              url
            }
          }
        }
      }
    }
  }
`

interface PageInfo {
  hasNextPage: boolean
  endCursor: string | null
}

interface Connection<T> {
  nodes: (T | null)[] | null
  pageInfo: PageInfo
}

interface Comment {
  id: string
  author: { login: string } | null
  body: string
  createdAt: string
  url: string
}

interface ReviewComment extends Comment {
  path: string
  line: number | null
}

interface Review {
  id: string
  author: { login: string } | null
  body: string
  state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING'
  submittedAt: string | null
  comments: Connection<ReviewComment>
}

export interface GitHubPullRequest {
  githubId: string
  repository: string
  number: number
  title: string
  url: string
  state: 'OPEN' | 'CLOSED' | 'MERGED'
  description: string
  additions: number
  deletions: number
  changedFiles: number
  createdAt: string
  updatedAt: string
  closedAt: string | null
  mergedAt: string | null
  reviews: Connection<Review> | null
  comments: Connection<Comment>
}

type PullRequestNode = Omit<GitHubPullRequest, 'repository'> & {
  repository: { nameWithOwner: string; owner: { id: string } }
}

interface PullRequestResponse {
  data?: { viewer?: { id: string; pullRequests: Connection<PullRequestNode> } | null } | null
  errors?: unknown[]
}

export interface GitHubPullRequestPage {
  pullRequests: GitHubPullRequest[]
  pageInfo: PageInfo
}

export async function fetchPullRequestPage(
  accessToken: string,
  request: typeof fetch = fetch,
): Promise<GitHubPullRequestPage> {
  let response: Response
  try {
    response = await request(GITHUB_GRAPHQL_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query: viewerPullRequestsQuery }),
      redirect: 'error',
    })
  } catch {
    throw new Error('Could not reach GitHub GraphQL')
  }

  if (!response.ok) {
    throw new Error(`GitHub GraphQL returned HTTP ${response.status}`)
  }

  let payload: PullRequestResponse | null
  try {
    payload = (await response.json()) as PullRequestResponse | null
  } catch {
    throw new Error('GitHub GraphQL returned invalid JSON')
  }
  // GitHub can return HTTP 200 with both data and errors.
  if (payload?.errors?.length) {
    throw new Error('GitHub GraphQL reported an error')
  }

  const viewer = payload?.data?.viewer
  const connection = viewer?.pullRequests
  if (
    typeof viewer?.id !== 'string' ||
    !connection ||
    (connection.nodes !== null && !Array.isArray(connection.nodes)) ||
    typeof connection.pageInfo?.hasNextPage !== 'boolean' ||
    (connection.pageInfo.endCursor !== null && typeof connection.pageInfo.endCursor !== 'string')
  ) {
    throw new Error('GitHub GraphQL response is missing pull request data')
  }

  const pullRequests: GitHubPullRequest[] = []
  for (const node of connection.nodes ?? []) {
    if (node === null) continue

    const { repository, ...pullRequest } = node
    if (typeof repository?.owner?.id !== 'string' || typeof repository.nameWithOwner !== 'string') {
      throw new Error('GitHub GraphQL response is missing repository ownership data')
    }
    if (repository.owner.id !== viewer.id) {
      pullRequests.push({ ...pullRequest, repository: repository.nameWithOwner })
    }
  }

  return { pullRequests, pageInfo: connection.pageInfo }
}
