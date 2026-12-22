@foreach (['notice' => __('Notices'), 'album' => __('Photo'), 'review' => __('Reviews'), 'trainee' => __('Trainee'), 'news' => __('News'), 'blog' => __('Blog')] as $kind => $label)
    {{-- Pictures go to an album that is there, or to a new one: chosen on the list. --}}
    <a href="{{ route($kind === 'album' ? 'staff.records.index' : 'staff.records.create', $kind) }}"><x-icon :name="App\Support\Panel::icon($kind)"/>{{ $label }}</a>
@endforeach
