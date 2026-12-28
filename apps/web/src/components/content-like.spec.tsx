import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentLike } from './content-like';

vi.mock('@/lib/session', () => ({ useSession: () => ({ userId: 'test-viewer' }) }));

describe('content reactions', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it('toggles, animates and synchronises duplicate publication controls', () => {
    render(<><ContentLike contentId="post-1" /><ContentLike contentId="post-1" compact /><ContentLike contentId="post-2" /></>);
    fireEvent.click(screen.getAllByRole('button', { name: 'Gostar' })[0]);
    expect(screen.getAllByRole('button', { name: 'Retirar gosto' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Gostar' })).toHaveLength(1);
    expect(document.querySelector('.like-effects .like-wave')).not.toBeNull();
    expect(document.querySelectorAll('.like-effects svg.like-spark')).toHaveLength(7);
    expect(document.querySelector('.like-plus-one')).toHaveTextContent('+1');
    fireEvent.click(screen.getAllByRole('button', { name: 'Retirar gosto' })[1]);
    expect(screen.getAllByRole('button', { name: 'Gostar' })).toHaveLength(3);
  });

  it('restores the personal reaction after remounting', () => {
    const view = render(<ContentLike contentId="post-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Gostar' }));
    view.unmount();
    render(<ContentLike contentId="post-1" />);
    expect(screen.getByRole('button', { name: 'Retirar gosto' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('.like-effects')).toBeNull();
  });
});
