import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import StatusMessage from '../../src/components/StatusMessage.vue';

describe('StatusMessage', () => {
  it('renders nothing when no message is provided', () => {
    const wrapper = mount(StatusMessage);
    expect(wrapper.find('p').exists()).toBe(false);
  });

  it('renders message when provided', () => {
    const wrapper = mount(StatusMessage, {
      props: {
        message: 'Hello World'
      }
    });
    expect(wrapper.find('p').text()).toBe('Hello World');
    expect(wrapper.find('p').classes()).toContain('status');
  });

  it('renders a spinner and article skeleton while loading', () => {
    const wrapper = mount(StatusMessage, {
      props: {
        message: '読み込み中...',
        loading: true
      }
    });
    expect(wrapper.find('.loading-spinner').exists()).toBe(true);
    expect(wrapper.find('.article-skeleton').exists()).toBe(true);
    expect(wrapper.find('.status').attributes('aria-busy')).toBe('true');
    expect(wrapper.find('.status').text()).toContain('読み込み中...');
  });
});
