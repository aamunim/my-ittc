@if ($paper->comment)<div class="prose">{{ App\Support\Learn::text($paper->comment) }}</div>@elseif (! $paper->voice_id)<p>{{ __('No comment.') }}</p>@endif
@if ($paper->voice_id)<audio class="hear" controls preload="none" src="{{ route('learn.paper.voice', $paper->id) }}?v={{ $paper->voice_id }}"></audio>@endif
