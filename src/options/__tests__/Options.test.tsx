import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Options from '../Options';

describe('Options Component', () => {
  beforeEach(() => {
    Object.defineProperty(global, 'chrome', {
      configurable: true,
      value: {
        storage: {
          sync: {
            get: jest.fn((_keys, cb) => cb({})),
            set: jest.fn((_obj, cb) => cb?.()),
            remove: jest.fn((_key, cb) => cb?.()),
          },
        },
      },
    });
  });

  it('loads default GitHub1s base URL and saves a valid custom https URL', async () => {
    render(<Options />);

    const input = await screen.findByLabelText('GitHub1s instance URL') as HTMLInputElement;
    expect(input.value).toBe('https://github1s.com');

    fireEvent.change(input, { target: { value: 'https://ide.example.com/github1s/' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save URL' }));

    await waitFor(() =>
      expect(chrome.storage.sync.set).toHaveBeenCalledWith(
        { github1sBaseUrl: 'https://ide.example.com/github1s' },
        expect.any(Function)
      )
    );
    expect(screen.getByText(/GitHub1s URL saved/i)).toBeTruthy();
  });

  it('rejects unsafe URL schemes and non-localhost http without writing to storage', async () => {
    render(<Options />);

    const input = await screen.findByLabelText('GitHub1s instance URL') as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save URL' }));

    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toBeTruthy();

    fireEvent.change(input, { target: { value: 'http://evil.com' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
  });

  it('resets custom GitHub1s URL back to default', async () => {
    (chrome.storage.sync.get as jest.Mock).mockImplementation((_keys, cb) =>
      cb({ github1sBaseUrl: 'https://github.dev' })
    );

    render(<Options />);

    const input = await screen.findByLabelText('GitHub1s instance URL') as HTMLInputElement;
    expect(input.value).toBe('https://github.dev');

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));

    await waitFor(() => expect(chrome.storage.sync.remove).toHaveBeenCalledWith('github1sBaseUrl', expect.any(Function)));
    expect(input.value).toBe('https://github1s.com');
  });
});
