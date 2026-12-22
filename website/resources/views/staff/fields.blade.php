@foreach ($fields as $name => [$label, $type])
    @if ($site->isPair($name))
        @include('staff.pair', ['en' => $site->own("{$name}_en"), 'bn' => $site->own($name)])
    @else
        @include('staff.field', ['value' => $site->own($name)])
    @endif
@endforeach
