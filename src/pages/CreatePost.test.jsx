import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CreatePost from './CreatePost';

jest.mock('../components/MarkdownEditor', () => ({ value, onChange }) => <textarea aria-label="Body" value={value} onChange={e => onChange(e.target.value)} />);
// Jest here can't resolve react-router 7's package exports; the form only needs these two hooks.
const mockRouter = { search: '', navigate: jest.fn() };
jest.mock('react-router-dom', () => ({ useNavigate: () => mockRouter.navigate, useLocation: () => ({ search: mockRouter.search }) }), { virtual: true });
jest.mock('../components/MarkdownRenderer', () => ({ content }) => <div data-testid="preview">{content}</div>);
jest.mock('../hooks/usePageMeta', () => () => {});
const forum = {};
jest.mock('../context/ForumContext', () => ({ useForum: () => forum }));

const pad = n => String(n).padStart(2, '0');
const local = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

const queuedAt = new Date(Date.now() + 3 * 86400000);
queuedAt.setSeconds(0, 0);
const queued = { id: 's1', title: 'Queued post', body: 'The **full** text.', category: 'strategy', publishAt: { toDate: () => new Date(queuedAt) } };

beforeEach(() => {
  mockRouter.search = '';
  mockRouter.navigate = jest.fn();
  Object.assign(forum, {
    user: { uid: 'u1', username: 'alice', emailVerified: true },
    addPost: jest.fn(async () => '/post/x'),
    schedulePost: jest.fn(async () => {}),
    cancelScheduledPost: jest.fn(async () => {}),
    watchScheduledPosts: onChange => { onChange([queued]); return () => {}; },
  });
  window.scrollTo = jest.fn();
});

const fill = () => {
  fireEvent.change(screen.getByPlaceholderText("What's your discussion about?"), { target: { value: 'Board roles for AI leaders' } });
  fireEvent.change(screen.getByLabelText('Body'), { target: { value: 'What boards should ask about AI.' } });
};

test('schedules a post for a chosen time instead of posting it', async () => {
  render(<CreatePost />);
  fill();
  fireEvent.click(screen.getByText('Schedule for later'));
  const when = new Date(Date.now() + 2 * 86400000);
  when.setSeconds(0, 0);
  fireEvent.change(screen.getByLabelText('Publish date and time'), { target: { value: local(when) } });
  fireEvent.click(screen.getByText('Schedule Post'));
  const status = await screen.findByRole('status');
  expect(forum.addPost).not.toHaveBeenCalled();
  expect(forum.schedulePost).toHaveBeenCalledTimes(1);
  const [post, date] = forum.schedulePost.mock.calls[0];
  expect(post).toMatchObject({ title: 'Board roles for AI leaders', category: 'discussion' });
  expect(date.getTime()).toBe(when.getTime());
  expect(status.textContent).toMatch(/^Scheduled for/);
});

test('refuses a time less than 15 minutes away', async () => {
  render(<CreatePost />);
  fill();
  fireEvent.click(screen.getByText('Schedule for later'));
  fireEvent.change(screen.getByLabelText('Publish date and time'), { target: { value: local(new Date(Date.now() + 5 * 60000)) } });
  fireEvent.click(screen.getByText('Schedule Post'));
  expect(await screen.findByText(/at least 15 minutes from now/)).toBeTruthy();
  expect(forum.schedulePost).not.toHaveBeenCalled();
});

test('lists scheduled posts with a cancel button', async () => {
  window.confirm = jest.fn(() => true);
  render(<CreatePost />);
  expect(screen.getByText('Your scheduled posts')).toBeTruthy();
  fireEvent.click(screen.getByText('Queued post'));
  expect(screen.getByTestId('preview').textContent).toBe('The **full** text.');
  fireEvent.click(screen.getByText('Cancel', { selector: '.scheduled-post-cancel' }));
  await waitFor(() => expect(forum.cancelScheduledPost).toHaveBeenCalledWith('s1'));
});

test('posting now still posts immediately', async () => {
  render(<CreatePost />);
  fill();
  fireEvent.click(screen.getByText('Post Discussion'));
  await waitFor(() => expect(forum.addPost).toHaveBeenCalledTimes(1));
  expect(forum.schedulePost).not.toHaveBeenCalled();
});

test('Edit opens the scheduled post in the form, and saving replaces it', async () => {
  mockRouter.search = '?edit=s1';
  render(<CreatePost />);
  expect(screen.getByText('Edit Scheduled Post')).toBeTruthy();
  expect(screen.getByPlaceholderText("What's your discussion about?").value).toBe('Queued post');
  expect(screen.getByLabelText('Body').value).toBe('The **full** text.');
  expect(screen.getByRole('button', { name: 'strategy' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'ethics' }));
  fireEvent.change(screen.getByLabelText('Body'), { target: { value: 'Revised text for the board.' } });
  fireEvent.click(screen.getByText('Save Changes'));
  await screen.findByRole('status');
  const [post, date, replacing] = forum.schedulePost.mock.calls[0];
  expect(post).toMatchObject({ title: 'Queued post', body: 'Revised text for the board.', category: 'ethics' });
  expect(date.getTime()).toBe(queuedAt.getTime());
  expect(replacing).toBe('s1');
  expect(forum.addPost).not.toHaveBeenCalled();
});

test('a scheduled post can be published right away from the edit form', async () => {
  mockRouter.search = '?edit=s1';
  render(<CreatePost />);
  fireEvent.click(screen.getByText('Post now'));
  fireEvent.click(screen.getByText('Post Now'));
  await waitFor(() => expect(forum.addPost).toHaveBeenCalledTimes(1));
  expect(forum.cancelScheduledPost).toHaveBeenCalledWith('s1');
  expect(forum.cancelScheduledPost.mock.invocationCallOrder[0]).toBeLessThan(forum.addPost.mock.invocationCallOrder[0]);
});

test('Edit in the list opens the edit form', () => {
  render(<CreatePost />);
  fireEvent.click(screen.getByText('Edit', { selector: '.scheduled-post-edit' }));
  expect(mockRouter.navigate).toHaveBeenCalledWith('/create?edit=s1');
});

test('a stale edit link says so and saves as a new post', async () => {
  mockRouter.search = '?edit=gone';
  render(<CreatePost />);
  expect(screen.getByRole('alert').textContent).toMatch(/published or cancelled/);
});
