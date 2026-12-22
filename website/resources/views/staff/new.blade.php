@foreach (['notice' => 'নোটিশ', 'album' => 'ছবি', 'review' => 'রিভিউ', 'trainee' => 'প্রশিক্ষণার্থী', 'news' => 'নতুন খবর', 'blog' => 'ব্লগ'] as $kind => $label)
    {{-- Pictures go to an album that is there, or to a new one: chosen on the list. --}}
    <a href="{{ route($kind === 'album' ? 'staff.records.index' : 'staff.records.create', $kind) }}"><x-icon :name="App\Support\Panel::icon($kind)"/>{{ $label }}</a>
@endforeach
