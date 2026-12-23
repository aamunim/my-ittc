{{-- The notices the college keeps on top of the first page. --}}
@php $onTop = App\Models\Learn\Post::onTop($me); @endphp
@if ($onTop->isNotEmpty())<ul class="ls ontop" aria-label="{{ __('Notices') }}">@foreach ($onTop as $post)<li><a href="{{ route('learn.notice', $post->id) }}"><span class="ico b"><x-icon name="bell"/></span><span class="grow"><b>{{ $post->title }}</b><small>{{ App\Models\Learn\Post::at($post->told_at) }}</small></span></a></li>@endforeach</ul>@endif
